
(() => {
  "use strict";

  // ==========================================
  // DIGITAL SHOWROOM — MAIN CONFIGURATION
  // ==========================================

  const GOOGLE_CLIENT_ID = "225519611551-ak5ebt0ns9pe78fsnmll6pjugtuo0fmj.apps.googleusercontent.com
";

  const STORAGE_KEY = "digitalShowroomItems";
  const PROFILE_KEY = "digitalShowroomProfile";
  const THEME_KEY = "digitalShowroomTheme";
  const FOLDER_NAME = "Digital Showroom Storage";
  const MANIFEST_NAME = "showroom-manifest.json";
  const ITEMS_PER_PAGE = 6;
  const MAX_FILE_SIZE = 50 * 1024 * 1024;

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const $$ = (selector, root = document) =>
    [...root.querySelectorAll(selector)];

  const gallery = $("#imageGallery");
  const searchInput = $("#searchInput");
  const categoryFilter = $("#categoryFilter");
  const sortItems = $("#sortItems");
  const emptyState = $("#emptyState");
  const itemModal = $("#itemModal");
  const itemForm = $("#itemForm");
  const imageViewer = $("#imageViewer");
  const toast = $("#toast");
  const connectDriveButton = $("#connectDriveButton");

  let googleAccessToken = null;
  let googleDriveFolderId =
    localStorage.getItem("digitalShowroomDriveFolderId");

  let manifestFileId = null;
  let items = [];
  let currentTab = "all";
  let currentPage = 1;
  let pendingImage = "";
  let profileImageData = "";
  let toastTimer = null;
  let cloudReady = false;

  const imageURLCache = new Map();

  // ==========================================
  // BASIC HELPERS
  // ==========================================

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2800);
  }

  function safeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function placeholderArt(title, color = "#e9eaff") {
    const safe = String(title || "My item").replace(/[<>&"]/g, "");

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg"
        width="800" height="560" viewBox="0 0 800 560">
        <rect width="800" height="560" fill="${color}"/>
        <circle cx="650" cy="100" r="150"
          fill="#ffffff" opacity=".35"/>
        <path d="M0 430 Q190 300 360 430 T800 390 V560 H0Z"
          fill="#ffffff" opacity=".38"/>
        <text x="50%" y="50%" text-anchor="middle"
          dominant-baseline="middle" font-family="Arial"
          font-size="38" fill="#515a91">${safe}</text>
        <text x="50%" y="62%" text-anchor="middle"
          font-family="Arial" font-size="17"
          fill="#727aa8">YOUR COLLECTION</text>
      </svg>`;

    return "data:image/svg+xml;charset=UTF-8," +
      encodeURIComponent(svg);
  }

  function isImageFile(file) {
    return /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name);
  }

  function getMimeType(file) {
    const extension = file.name.split(".").pop().toLowerCase();

    const types = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      gif: "image/gif",
      pdf: "application/pdf",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ppt: "application/vnd.ms-powerpoint",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      txt: "text/plain"
    };

    return types[extension] || file.type || "application/octet-stream";
  }

  function validateDriveFile(file) {
    if (!file) {
      throw new Error("Please choose a file.");
    }

    const allowed =
      /\.(jpg|jpeg|png|webp|gif|pdf|doc|docx|xls|xlsx|ppt|pptx|txt)$/i;

    if (!allowed.test(file.name)) {
      throw new Error("Unsupported file type.");
    }

    if (file.size > MAX_FILE_SIZE) {
      throw new Error("File must be 50 MB or smaller.");
    }

    return file;
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => resolve(reader.result);
      reader.onerror = () =>
        reject(new Error("Could not read this image."));

      reader.readAsDataURL(file);
    });
  }

  function readProfileImage(file) {
    if (!file || !isImageFile(file)) {
      return Promise.reject(
        new Error("Please choose a valid profile image.")
      );
    }

    if (file.size > 3 * 1024 * 1024) {
      return Promise.reject(
        new Error("Profile image must be 3 MB or smaller.")
      );
    }

    return readFileAsDataURL(file);
  }

  // ==========================================
  // LOCAL STORAGE
  // ==========================================

  const sampleItems = [
    {
      id: "sample-1",
      name: "Creative workspace",
      description: "A little inspiration for my everyday projects.",
      category: "Personal",
      collection: "Daily inspiration",
      favorite: true,
      image: placeholderArt("Creative workspace", "#e7eaff"),
      createdAt: 3
    },
    {
      id: "sample-2",
      name: "Art study",
      description: "A visual study and a work in progress.",
      category: "Art",
      collection: "Creative works",
      favorite: false,
      image: placeholderArt("Art study", "#f4e9e5"),
      createdAt: 2
    },
    {
      id: "sample-3",
      name: "Collectible piece",
      description: "A special piece from my personal collection.",
      category: "Collectibles",
      collection: "My collection",
      favorite: true,
      image: placeholderArt("Collectible piece", "#e5f0eb"),
      createdAt: 1
    }
  ];

  function loadItems() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);

      return stored === null
        ? [...sampleItems]
        : JSON.parse(stored);
    } catch (error) {
      console.error("Could not load items:", error);
      return [...sampleItems];
    }
  }

  function saveItems() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));

      if (googleAccessToken && cloudReady) {
        saveCloudManifest().catch(error => {
          console.error("Cloud save error:", error);
          showToast("Saved locally. Cloud sync failed.");
        });
      }

      return true;
    } catch (error) {
      console.error(error);
      showToast("Browser storage is full.");
      return false;
    }
  }

  // ==========================================
  // GOOGLE DRIVE CONNECTION
  // ==========================================

  function connectGoogleDrive() {
    if (
      !window.google ||
      !google.accounts ||
      !GOOGLE_CLIENT_ID ||
      GOOGLE_CLIENT_ID.includes("PASTE_")
    ) {
      showToast("Check your Google OAuth Client ID.");
      return;
    }

    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "https://www.googleapis.com/auth/drive.file",

      callback: async response => {
        if (response.error || !response.access_token) {
          showToast("Google authentication failed.");
          return;
        }

        googleAccessToken = response.access_token;

        connectDriveButton.textContent = "☁ Connecting...";

        try {
          await createDriveFolder();
          await loadCloudManifest();

          cloudReady = true;

          connectDriveButton.textContent = "☁ Drive connected";

          saveItems();

          renderGallery();
          showToast("Google Drive connected.");
        } catch (error) {
          console.error(error);
          cloudReady = false;
          connectDriveButton.textContent = "☁ Connect Google Drive";
          showToast(error.message || "Drive connection failed.");
        }
      }
    });

    tokenClient.requestAccessToken();
  }

  async function driveRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${googleAccessToken}`
      }
    });

    if (!response.ok) {
      let message = "Google Drive request failed.";

      try {
        const error = await response.json();
        message = error.error?.message || message;
      } catch {}

      throw new Error(message);
    }

    return response;
  }

  async function createDriveFolder() {
    const query =
      `name='${FOLDER_NAME}' and ` +
      `mimeType='application/vnd.google-apps.folder' and trashed=false`;

    const searchURL =
      "https://www.googleapis.com/drive/v3/files?q=" +
      encodeURIComponent(query) +
      "&fields=files(id,name)&pageSize=1";

    const searchResponse = await driveRequest(searchURL);
    const searchData = await searchResponse.json();

    if (searchData.files.length > 0) {
      googleDriveFolderId = searchData.files[0].id;
    } else {
      const createResponse = await driveRequest(
        "https://www.googleapis.com/drive/v3/files",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            name: FOLDER_NAME,
            mimeType: "application/vnd.google-apps.folder"
          })
        }
      );

      const folder = await createResponse.json();
      googleDriveFolderId = folder.id;
    }

    localStorage.setItem(
      "digitalShowroomDriveFolderId",
      googleDriveFolderId
    );
  }

  connectDriveButton.addEventListener(
    "click",
    connectGoogleDrive
  );

  // ==========================================
  // DRIVE FILE UPLOAD
  // ==========================================

  async function uploadFileToDrive(file) {
    validateDriveFile(file);

    if (!googleAccessToken || !googleDriveFolderId) {
      throw new Error("Connect Google Drive first.");
    }

    const metadata = {
      name: file.name,
      mimeType: getMimeType(file),
      parents: [googleDriveFolderId]
    };

    const formData = new FormData();

    formData.append(
      "metadata",
      new Blob([JSON.stringify(metadata)], {
        type: "application/json"
      })
    );

    formData.append("file", file);

    const response = await driveRequest(
      "https://www.googleapis.com/upload/drive/v3/files" +
      "?uploadType=multipart&fields=id,name,mimeType,size,webViewLink",
      {
        method: "POST",
        body: formData
      }
    );

    return response.json();
  }

  // ==========================================
  // CLOUD MANIFEST
  // ==========================================

  async function findManifest() {
    const query =
      `name='${MANIFEST_NAME}' and ` +
      `'${googleDriveFolderId}' in parents and trashed=false`;

    const url =
      "https://www.googleapis.com/drive/v3/files?q=" +
      encodeURIComponent(query) +
      "&fields=files(id,name)&pageSize=1";

    const response = await driveRequest(url);
    const data = await response.json();

    return data.files[0] || null;
  }

  async function saveCloudManifest() {
    if (!googleAccessToken || !googleDriveFolderId) {
      return;
    }

    const profile = (() => {
      try {
        return JSON.parse(
          localStorage.getItem(PROFILE_KEY) || "{}"
        );
      } catch {
        return {};
      }
    })();

    const manifest = {
      version: 1,
      updatedAt: Date.now(),
      items,
      profile: {
        name: profile.name || "Your Name"
      }
    };

    const body = JSON.stringify(manifest);

    if (!manifestFileId) {
      const existing = await findManifest();
      manifestFileId = existing?.id || null;
    }

    if (manifestFileId) {
      await driveRequest(
        "https://www.googleapis.com/upload/drive/v3/files/" +
        encodeURIComponent(manifestFileId) +
        "?uploadType=media",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body
        }
      );
    } else {
      const formData = new FormData();

      formData.append(
        "metadata",
        new Blob(
          [JSON.stringify({
            name: MANIFEST_NAME,
            mimeType: "application/json",
            parents: [googleDriveFolderId]
          })],
          { type: "application/json" }
        )
      );

      formData.append(
        "file",
        new Blob([body], { type: "application/json" })
      );

      const response = await driveRequest(
        "https://www.googleapis.com/upload/drive/v3/files" +
        "?uploadType=multipart&fields=id",
        {
          method: "POST",
          body: formData
        }
      );

      const created = await response.json();
      manifestFileId = created.id;
    }
  }

  async function loadCloudManifest() {
    const manifestFile = await findManifest();

    if (!manifestFile) {
      manifestFileId = null;
      await saveCloudManifest();
      return;
    }

    manifestFileId = manifestFile.id;

    const response = await driveRequest(
      "https://www.googleapis.com/drive/v3/files/" +
      encodeURIComponent(manifestFileId) +
      "?alt=media"
    );

    const manifest = await response.json();

    if (manifest.version !== 1 || !Array.isArray(manifest.items)) {
      throw new Error("The cloud manifest is not valid.");
    }

    items = manifest.items;

    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));

    if (manifest.profile?.name) {
      const oldProfile = JSON.parse(
        localStorage.getItem(PROFILE_KEY) || "{}"
      );

      localStorage.setItem(
        PROFILE_KEY,
        JSON.stringify({
          ...oldProfile,
          name: manifest.profile.name
        })
      );

      $("#profileName").textContent = manifest.profile.name;
      $("#profileNameInput").value = manifest.profile.name;
    }
  }

  // ==========================================
  // PRIVATE DRIVE IMAGE PREVIEW
  // ==========================================

  async function getDriveImageURL(fileId) {
    if (imageURLCache.has(fileId)) {
      return imageURLCache.get(fileId);
    }

    if (!googleAccessToken) {
      return null;
    }

    const response = await driveRequest(
      "https://www.googleapis.com/drive/v3/files/" +
      encodeURIComponent(fileId) +
      "?alt=media"
    );

    const blob = await response.blob();
    const objectURL = URL.createObjectURL(blob);

    imageURLCache.set(fileId, objectURL);

    return objectURL;
  }

  async function updateDriveImagePreviews() {
    if (!googleAccessToken) return;

    const imageElements = $$(".item-image[data-drive-id]", gallery);

    for (const image of imageElements) {
      const fileId = image.dataset.driveId;

      try {
        const url = await getDriveImageURL(fileId);

        if (url) image.src = url;
      } catch (error) {
        console.warn("Image preview unavailable:", error);
      }
    }
  }

  // ==========================================
  // ITEM DATA AND FILTERS
  // ==========================================

  items = loadItems();

  function getVisibleItems() {
    const term = searchInput.value.trim().toLowerCase();
    const category = categoryFilter.value;

    let result = items.filter(item => {
      const matchesTerm = [
        item.name,
        item.description,
        item.category,
        item.collection
      ].join(" ").toLowerCase().includes(term);

      const matchesCategory =
        category === "all" || item.category === category;

      const matchesTab =
        currentTab === "all" ||
        (currentTab === "favorites" && item.favorite) ||
        (
          currentTab === "collections" &&
          Boolean(item.collection && item.collection.trim())
        );

      return matchesTerm && matchesCategory && matchesTab;
    });

    switch (sortItems.value) {
      case "oldest":
        result.sort((a, b) => a.createdAt - b.createdAt);
        break;

      case "az":
        result.sort((a, b) => a.name.localeCompare(b.name));
        break;

      case "za":
        result.sort((a, b) => b.name.localeCompare(a.name));
        break;

      default:
        result.sort((a, b) => b.createdAt - a.createdAt);
    }

    return result;
  }

  function updateStats() {
    $("#totalItems").textContent = items.length;

    $("#favoriteCount").textContent =
      items.filter(item => item.favorite).length;

    $("#categoryCount").textContent =
      new Set(items.map(item => item.category)).size;

    $("#allTabCount").textContent = items.length;
  }

  // ==========================================
  // GALLERY
  // ==========================================

  function renderGallery() {
    const filtered = getVisibleItems();

    const totalPages = Math.max(
      1,
      Math.ceil(filtered.length / ITEMS_PER_PAGE)
    );

    currentPage = Math.min(currentPage, totalPages);

    const start = (currentPage - 1) * ITEMS_PER_PAGE;

    const pageItems = filtered.slice(
      start,
      start + ITEMS_PER_PAGE
    );

    gallery.innerHTML = pageItems.map(item => {
      const isDocument =
        item.fileType && !item.fileType.startsWith("image/");

      const preview = isDocument
        ? `
          <div class="item-document-preview"
            data-action="view"
            data-id="${safeText(item.id)}">
            <span class="document-icon">📄</span>
            <span>${safeText(item.fileName || "Document")}</span>
          </div>
        `
        : `
          <div class="item-image-wrap"
            data-action="view"
            data-id="${safeText(item.id)}">
            <img
              class="item-image"
              src="${safeText(item.image || placeholderArt(item.name))}"
              ${item.driveFile?.id ? `data-drive-id="${safeText(item.driveFile.id)}"` : ""}
              alt="${safeText(item.name)}"
              loading="lazy">
          </div>
        `;

      return `
        <article class="item-card" data-id="${safeText(item.id)}">
          ${preview}

          <div class="item-card-body">
            <div class="item-card-top">
              <h3>${safeText(item.name)}</h3>

              <div class="card-actions">
                <button
                  class="favorite-button ${item.favorite ? "is-favorite" : ""}"
                  data-action="favorite"
                  data-id="${safeText(item.id)}"
                  aria-label="Toggle favorite">
                  ${item.favorite ? "♥" : "♡"}
                </button>

                <button
                  class="card-menu-button"
                  data-action="menu"
                  data-id="${safeText(item.id)}"
                  aria-label="Item options">•••</button>

                <div class="dropdown-menu"
                  data-menu="${safeText(item.id)}">
                  <button data-action="details" data-id="${safeText(item.id)}">View details</button>
                  <button data-action="edit" data-id="${safeText(item.id)}">Edit item</button>
                  <button data-action="delete" data-id="${safeText(item.id)}">Delete item</button>
                </div>
              </div>
            </div>

            <p class="item-description">
              ${safeText(item.description || "No description added yet.")}
            </p>

            <div class="item-meta">
              <span class="category-pill">
                ${safeText(item.category)}
              </span>
              <span>${safeText(item.collection || "Unsorted")}</span>
            </div>
          </div>
        </article>
      `;
    }).join("");

    emptyState.hidden = filtered.length !== 0;
    gallery.hidden = filtered.length === 0;

    $("#paginationSummary").textContent = filtered.length
      ? `Showing ${start + 1}–${Math.min(start + ITEMS_PER_PAGE, filtered.length)} of ${filtered.length} items`
      : "Showing 0 items";

    $("#pageInfo").textContent =
      `Page ${currentPage} of ${totalPages}`;

    $("#prevPage").disabled = currentPage === 1;
    $("#nextPage").disabled = currentPage === totalPages;

    updateStats();
    updateDriveImagePreviews();
  }

  function resetAndRender() {
    currentPage = 1;
    renderGallery();
  }

  // ==========================================
  // MODALS
  // ==========================================

  function openModal(modal) {
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");

    const firstInput = $(
      "input:not([type=hidden]), textarea, select",
      modal
    );

    if (firstInput) {
      setTimeout(() => firstInput.focus(), 50);
    }
  }

  function closeModal(modal) {
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
  }

  function openItemModal(item = null) {
    itemForm.reset();

    $("#itemId").value = item?.id || "";
    $("#modalTitle").textContent =
      item ? "Edit item" : "Add a new item";

    $("#saveItemButton").textContent =
      item ? "Save changes" : "Save item";

    $("#itemName").value = item?.name || "";
    $("#itemDescription").value = item?.description || "";
    $("#itemCategory").value = item?.category || "Collectibles";
    $("#itemCollection").value = item?.collection || "";
    $("#itemFavorite").checked = Boolean(item?.favorite);

    pendingImage = item?.image || "";

    $("#imagePreviewWrap").hidden = !item?.image;

    if (item?.image) {
      $("#imagePreview").src = item.image;
    }

    openModal(itemModal);
  }

  // ==========================================
  // ITEM FILE SELECTION
  // ==========================================

  $("#itemImage").addEventListener("change", async event => {
    const file = event.target.files[0];

    if (!file) return;

    try {
      validateDriveFile(file);

      if (isImageFile(file)) {
        pendingImage = await readFileAsDataURL(file);

        $("#imagePreview").src = pendingImage;
        $("#imagePreviewWrap").hidden = false;
      } else {
        pendingImage = "";
        $("#imagePreviewWrap").hidden = true;

        showToast("Document selected: " + file.name);
      }
    } catch (error) {
      showToast(error.message);
      event.target.value = "";
    }
  });

  // ==========================================
  // SAVE ITEM
  // ==========================================

  itemForm.addEventListener("submit", async event => {
    event.preventDefault();

    const id = $("#itemId").value;
    const existing = items.find(item => item.id === id);
    const name = $("#itemName").value.trim();
    const file = $("#itemImage").files[0];

    if (!name) {
      showToast("Please enter an item name.");
      return;
    }

    try {
      let driveFile = existing?.driveFile || null;
      let image = existing?.image || placeholderArt(name);
      let fileType = existing?.fileType || "";
      let fileName = existing?.fileName || "";

      if (file) {
        if (!googleAccessToken || !googleDriveFolderId) {
          throw new Error("Connect Google Drive before uploading files.");
        }

        showToast("Uploading file to Google Drive...");

        driveFile = await uploadFileToDrive(file);
        fileType = driveFile.mimeType || getMimeType(file);
        fileName = driveFile.name || file.name;

        if (isImageFile(file)) {
          image = placeholderArt(name);
        } else {
          image = "";
        }
      }

      const newItem = {
        id: id || (
          crypto.randomUUID
            ? crypto.randomUUID()
            : String(Date.now())
        ),

        name,
        description: $("#itemDescription").value.trim(),
        category: $("#itemCategory").value,
        collection: $("#itemCollection").value.trim(),
        favorite: $("#itemFavorite").checked,

        image,
        driveFile,
        fileName,
        fileType,

        createdAt: existing?.createdAt || Date.now()
      };

      if (existing) {
        items = items.map(item =>
          item.id === id ? newItem : item
        );
      } else {
        items.unshift(newItem);
      }

      if (saveItems()) {
        closeModal(itemModal);
        resetAndRender();

        if (googleAccessToken && cloudReady) {
          await saveCloudManifest();
        }

        showToast(
          existing ? "Item updated." : "Item added to your showroom."
        );
      }
    } catch (error) {
      console.error("Item save error:", error);
      showToast(error.message || "Could not save item.");
    }
  });

  // ==========================================
  // GALLERY ACTIONS
  // ==========================================

  gallery.addEventListener("click", async event => {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const { action, id } = button.dataset;
    const item = items.find(entry => entry.id === id);

    if (!item) return;

    if (action === "menu") {
      const menu = $(`[data-menu="${CSS.escape(id)}"]`, gallery);

      $$(".dropdown-menu", gallery).forEach(other => {
        if (other !== menu) other.classList.remove("open");
      });

      menu?.classList.toggle("open");
    }

    if (action === "favorite") {
      item.favorite = !item.favorite;

      saveItems();
      renderGallery();
    }

    if (action === "view") {
      if (item.driveFile?.id && item.fileType &&
          !item.fileType.startsWith("image/")) {
        window.open(
          `https://drive.google.com/file/d/${encodeURIComponent(item.driveFile.id)}/view`,
          "_blank",
          "noopener"
        );
      } else {
        let image = item.image;

        if (item.driveFile?.id) {
          try {
            image = await getDriveImageURL(item.driveFile.id);
          } catch {
            showToast("Could not load image from Google Drive.");
            return;
          }
        }

        $("#largeImage").src = image || placeholderArt(item.name);
        $("#largeImage").alt = item.name;
        $("#imageCaption").textContent = item.name;

        imageViewer.classList.add("show");
        imageViewer.setAttribute("aria-hidden", "false");
      }
    }

    if (action === "edit") {
      openItemModal(item);
    }

    if (action === "details") {
      const isDocument =
        item.fileType && !item.fileType.startsWith("image/");

      $("#detailsTitle").textContent = item.name;

      $("#detailsContent").innerHTML = `
        ${
          isDocument
            ? `<p class="details-copy">📄 ${safeText(item.fileName || "Document")}</p>`
            : `<img class="details-image" src="${safeText(item.image || placeholderArt(item.name))}" alt="${safeText(item.name)}">`
        }

        <p class="details-copy">
          ${safeText(item.description || "No description.")}
        </p>

        <p class="details-copy">
          <strong>Category:</strong> ${safeText(item.category)}<br>
          <strong>Collection:</strong> ${safeText(item.collection || "Unsorted")}<br>
          <strong>Favorite:</strong> ${item.favorite ? "Yes" : "No"}
        </p>
      `;

      openModal($("#detailsModal"));

      if (!isDocument && item.driveFile?.id) {
        try {
          const image = await getDriveImageURL(item.driveFile.id);
          $(".details-image", $("#detailsContent")).src = image;
        } catch (error) {
          console.warn(error);
        }
      }
    }

    if (action === "delete") {
      if (confirm(`Delete "${item.name}" from your showroom?`)) {
        items = items.filter(entry => entry.id !== id);

        saveItems();
        resetAndRender();

        showToast("Item deleted from showroom.");
      }
    }
  });

  document.addEventListener("click", event => {
    if (!event.target.closest(".card-actions")) {
      $$(".dropdown-menu.open").forEach(menu => {
        menu.classList.remove("open");
      });
    }
  });

  // ==========================================
  // SEARCH, FILTER AND SORT
  // ==========================================

  [searchInput, categoryFilter, sortItems].forEach(control => {
    control.addEventListener(
      control === searchInput ? "input" : "change",
      resetAndRender
    );
  });

  // ==========================================
  // TABS
  // ==========================================

  $$(".tab-button").forEach(button => {
    button.addEventListener("click", () => {
      currentTab = button.dataset.tab;

      $$(".tab-button").forEach(tab => {
        const active = tab === button;

        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });

      $("#sectionTitle").textContent =
        currentTab === "all"
          ? "My items"
          : currentTab === "collections"
            ? "Collections"
            : "Favorites";

      $("#sectionSubtitle").textContent =
        currentTab === "collections"
          ? "Items that belong to a named collection."
          : currentTab === "favorites"
            ? "The items you have marked as favorites."
            : "Browse and organize the things you have collected.";

      resetAndRender();
    });
  });

  // ==========================================
  // PAGINATION
  // ==========================================

  $("#prevPage").addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage--;
      renderGallery();
    }
  });

  $("#nextPage").addEventListener("click", () => {
    const pages = Math.max(
      1,
      Math.ceil(getVisibleItems().length / ITEMS_PER_PAGE)
    );

    if (currentPage < pages) {
      currentPage++;
      renderGallery();
    }
  });

  // ==========================================
  // ADD ITEM BUTTONS
  // ==========================================

  $("#addItemTopButton").addEventListener(
    "click",
    () => openItemModal()
  );

  $("#uploadShortcut").addEventListener(
    "click",
    () => openItemModal()
  );

  $("#emptyAddButton").addEventListener(
    "click",
    () => openItemModal()
  );

  // ==========================================
  // MODAL CLOSE BUTTONS
  // ==========================================

  $$("[data-close-modal]").forEach(button => {
    button.addEventListener("click", () => {
      closeModal(button.closest(".modal-backdrop"));
    });
  });

  $$(".modal-backdrop").forEach(backdrop => {
    backdrop.addEventListener("click", event => {
      if (event.target === backdrop) {
        closeModal(backdrop);
      }
    });
  });

  // ==========================================
  // IMAGE VIEWER
  // ==========================================

  $("#closeViewer").addEventListener("click", () => {
    imageViewer.classList.remove("show");
    imageViewer.setAttribute("aria-hidden", "true");
  });

  imageViewer.addEventListener("click", event => {
    if (event.target === imageViewer) {
      imageViewer.classList.remove("show");
      imageViewer.setAttribute("aria-hidden", "true");
    }
  });

  // ==========================================
  // DARK MODE
  // ==========================================

  function setTheme(theme) {
    document.body.classList.toggle(
      "dark-mode",
      theme === "dark"
    );

    localStorage.setItem(THEME_KEY, theme);

    $("#themeToggle").textContent =
      theme === "dark" ? "☀" : "◐";
  }

  setTheme(localStorage.getItem(THEME_KEY) || "light");

  $("#themeToggle").addEventListener("click", () => {
    setTheme(
      document.body.classList.contains("dark-mode")
        ? "light"
        : "dark"
    );
  });

  $("#sidebarThemeButton").addEventListener("click", () => {
    setTheme(
      document.body.classList.contains("dark-mode")
        ? "light"
        : "dark"
    );
  });

  // ==========================================
  // PROFILE
  // ==========================================

  let profile = {};

  try {
    profile = JSON.parse(
      localStorage.getItem(PROFILE_KEY) || "{}"
    );
  } catch {
    profile = {};
  }

  if (profile.name) {
    $("#profileName").textContent = profile.name;
    $("#profileNameInput").value = profile.name;
  }

  if (profile.image) {
    profileImageData = profile.image;
    $("#profileImage").src = profile.image;
  } else {
    $("#profileImage").src = placeholderArt("Profile");
  }

  $("#editProfileButton").addEventListener("click", () => {
    openModal($("#profileModal"));
  });

  $("#profileForm").addEventListener("submit", async event => {
    event.preventDefault();

    const name =
      $("#profileNameInput").value.trim() || "Your Name";

    const file = $("#profileUpload").files[0];

    try {
      if (file) {
        profileImageData = await readProfileImage(file);
      }

      profile = {
        name,
        image: profileImageData
      };

      localStorage.setItem(
        PROFILE_KEY,
        JSON.stringify(profile)
      );

      $("#profileName").textContent = name;

      if (profileImageData) {
        $("#profileImage").src = profileImageData;
      }

      closeModal($("#profileModal"));

      if (googleAccessToken && cloudReady) {
        await saveCloudManifest();
      }

      showToast("Profile saved.");
    } catch (error) {
      showToast(error.message);
    }
  });

  // ==========================================
  // SIDEBAR NAVIGATION
  // ==========================================

  $$(".nav-link[data-section]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();

      $$(".nav-link[data-section]").forEach(nav => {
        nav.classList.toggle("active", nav === link);
      });

      const section = link.dataset.section;

      $("#breadcrumbTitle").textContent =
        link.textContent.trim();

      if (section === "home") {
        $("#overviewSection").scrollIntoView({
          behavior: "smooth"
        });

        currentTab = "all";
      } else {
        $("#itemsSection").scrollIntoView({
          behavior: "smooth"
        });

        currentTab =
          section === "collections"
            ? "collections"
            : section === "favorites"
              ? "favorites"
              : "all";
      }

      const tab = $(
        `.tab-button[data-tab="${currentTab}"]`
      );

      if (tab) tab.click();

      $("#sidebar").classList.remove("open");
    });
  });

  $("#mobileMenuButton").addEventListener("click", () => {
    $("#sidebar").classList.toggle("open");
  });

  $("#settingsButton").addEventListener("click", () => {
    showToast(
      "Use the appearance button to change your theme, or edit your profile."
    );
  });

  // ==========================================
  // KEYBOARD SHORTCUTS
  // ==========================================

  document.addEventListener("keydown", event => {
    if (
      event.key === "/" &&
      !["INPUT", "TEXTAREA"].includes(
        document.activeElement.tagName
      )
    ) {
      event.preventDefault();
      searchInput.focus();
    }

    if (event.key === "Escape") {
      $$(".modal-backdrop.show").forEach(closeModal);

      imageViewer.classList.remove("show");
      imageViewer.setAttribute("aria-hidden", "true");

      $("#sidebar").classList.remove("open");
    }
  });

  // ==========================================
  // INITIAL DISPLAY
  // ==========================================

  renderGallery();

})();
