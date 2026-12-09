
/* DIGITAL SHOWROOM — IndexedDB + Firebase + Google Drive */
(() => {
  "use strict";

  // ==========================================
  // 1. CONFIGURATION
  // ==========================================

  const firebaseConfig = {
    apiKey: "AIzaSyCToOK7saLVqNOw9ctJuAkhbotqZs2TgmA",
    authDomain: "digital-showroom-838e2.firebaseapp.com",
    projectId: "digital-showroom-838e2",
    storageBucket: "digital-showroom-838e2.firebasestorage.app",
    messagingSenderId: "82566908680",
    appId: "1:82566908680:web:d7e407445a4da15abbbabd",
    measurementId: "G-MLFYEFD239"
  };

  const GOOGLE_CLIENT_ID =
    "225519611551-ak5ebt0ns9pe78fsnmll6pjugtuo0fmj.apps.googleusercontent.com";

  const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
  const DRIVE_FOLDER_NAME = "Digital Showroom Uploads";

  const DB_NAME = "DigitalShowroomDB";
  const DB_VERSION = 1;

  const ITEMS_PER_PAGE = 6;

  const STORAGE_KEY = "digitalShowroomItems_v1";
  const PROFILE_KEY = "digitalShowroomProfile_v1";
  const THEME_KEY = "digitalShowroomTheme_v1";

  // ==========================================
  // 2. SELECTORS
  // ==========================================

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const $$ = (selector, root = document) =>
    [...root.querySelectorAll(selector)];

  // ==========================================
  // 3. FIREBASE INITIALIZATION
  // ==========================================

  let auth = null;
  let firestore = null;
  let firebaseReady = false;

  try {
    if (!window.firebase) {
      throw new Error("Firebase SDK could not be loaded.");
    }

    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }

    auth = firebase.auth();
    firestore = firebase.firestore();

    firebaseReady = true;

  } catch (error) {
    console.error("Firebase initialization error:", error);
  }

  // ==========================================
  // 4. ELEMENTS
  // ==========================================

  const gallery = $("#imageGallery");
  const searchInput = $("#searchInput");
  const categoryFilter = $("#categoryFilter");
  const sortItems = $("#sortItems");
  const emptyState = $("#emptyState");

  const itemModal = $("#itemModal");
  const itemForm = $("#itemForm");
  const imageViewer = $("#imageViewer");
  const toast = $("#toast");

  const authSection = $("#authSection");
  const appShell = $("#appShell");

  const loginForm = $("#loginForm");
  const registerForm = $("#registerForm");

  const loginEmail = $("#loginEmail");
  const loginPassword = $("#loginPassword");

  const registerName = $("#registerName");
  const registerEmail = $("#registerEmail");
  const registerPassword = $("#registerPassword");

  const authMessage = $("#authMessage");
  const logoutButton = $("#logoutButton");

  const connectDriveButton = $("#connectDriveButton");
  const shareShowroomButton = $("#shareShowroomButton");

  // ==========================================
  // 5. APPLICATION STATE
  // ==========================================

  let db = null;
  let items = [];

  let currentTab = "all";
  let currentPage = 1;

  let pendingImage = null;
  let profileImageBlob = null;
  let profileDriveId = null;

  let googleAccessToken = null;
  let googleDriveFolderId = null;
  let tokenClient = null;

  let toastTimer = null;
  let initialized = false;

  const galleryURLs = new Set();
  const temporaryURLs = new Set();

  // ==========================================
  // 6. IMAGE URL MANAGEMENT
  // ==========================================

  function createImageURL(blob, collection = temporaryURLs) {
    if (!blob) return "";

    const url = URL.createObjectURL(blob);
    collection.add(url);

    return url;
  }

  function revokeURLs(collection) {
    collection.forEach(url => URL.revokeObjectURL(url));
    collection.clear();
  }

  function clearGalleryURLs() {
    revokeURLs(galleryURLs);
  }

  window.addEventListener("beforeunload", () => {
    clearGalleryURLs();
    revokeURLs(temporaryURLs);
  });

  // ==========================================
  // 7. TOAST AND TEXT
  // ==========================================

  function showToast(message) {
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 3000);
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

  // ==========================================
  // 8. INDEXEDDB
  // ==========================================

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;

        if (!database.objectStoreNames.contains("items")) {
          database.createObjectStore("items", {
            keyPath: "id"
          });
        }

        if (!database.objectStoreNames.contains("settings")) {
          database.createObjectStore("settings", {
            keyPath: "key"
          });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(request.error);
      };

      request.onblocked = () => {
        reject(new Error("Database upgrade is blocked."));
      };
    });
  }

  function dbRequest(storeName, mode, action) {
    return new Promise((resolve, reject) => {
      if (!db) {
        reject(new Error("Database is not ready."));
        return;
      }

      const transaction = db.transaction(storeName, mode);
      const request = action(transaction.objectStore(storeName));

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);

      transaction.onabort = () => {
        reject(transaction.error || new Error("Database transaction failed."));
      };
    });
  }

  const getAllItems = () =>
    dbRequest("items", "readonly", store => store.getAll());

  const putItem = item =>
    dbRequest("items", "readwrite", store => store.put(item));

  const deleteItem = id =>
    dbRequest("items", "readwrite", store => store.delete(id));

  const getSetting = key =>
    dbRequest("settings", "readonly", store => store.get(key));

  const putSetting = (key, value) =>
    dbRequest("settings", "readwrite", store =>
      store.put({ key, value })
    );

  // ==========================================
  // 9. IMAGE OPTIMIZATION
  // ==========================================

  async function optimizeImage(file) {
    if (!file || !file.type.startsWith("image/")) {
      throw new Error("Please select a valid image.");
    }

    if (file.size > 20 * 1024 * 1024) {
      throw new Error("Image must be smaller than 20 MB.");
    }

    if (!window.createImageBitmap) {
      throw new Error("Your browser does not support image optimization.");
    }

    const bitmap = await createImageBitmap(file);

    const maxSize = 1800;

    const scale = Math.min(
      1,
      maxSize / Math.max(bitmap.width, bitmap.height)
    );

    const canvas = document.createElement("canvas");

    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");

    if (!context) {
      bitmap.close();
      throw new Error("Could not process the image.");
    }

    context.drawImage(
      bitmap,
      0,
      0,
      canvas.width,
      canvas.height
    );

    bitmap.close();

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error("Image optimization failed."));
          return;
        }

        resolve(blob);
      }, "image/webp", 0.82);
    });
  }

  // ==========================================
  // 10. SAMPLE ITEMS
  // ==========================================

  function placeholderArt(title, color = "#e9eaff") {
    const safe = String(title).replace(/[<>&"]/g, "");

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg"
        width="800" height="560">
        <rect width="800" height="560" fill="${color}"/>
        <text x="50%" y="50%" text-anchor="middle"
          font-size="38" fill="#515a91">${safe}</text>
      </svg>
    `;

    return new Blob([svg], {
      type: "image/svg+xml"
    });
  }

  const sampleItems = [
    {
      id: "sample-1",
      name: "Creative workspace",
      description: "A little inspiration for my everyday projects.",
      category: "Personal",
      collection: "Daily inspiration",
      favorite: true,
      imageBlob: placeholderArt("Creative workspace"),
      createdAt: 3
    },
    {
      id: "sample-2",
      name: "Art study",
      description: "A visual study and a work in progress.",
      category: "Art",
      collection: "Creative works",
      favorite: false,
      imageBlob: placeholderArt("Art study", "#f4e9e5"),
      createdAt: 2
    },
    {
      id: "sample-3",
      name: "Collectible piece",
      description: "A special piece from my personal collection.",
      category: "Collectibles",
      collection: "My collection",
      favorite: true,
      imageBlob: placeholderArt("Collectible piece", "#e5f0eb"),
      createdAt: 1
    }
  ];

  // ==========================================
  // 11. OLD DATA MIGRATION
  // ==========================================

  async function migrateOldItems() {
    const existing = await getAllItems();

    if (existing.length) {
      return existing;
    }

    let oldItems = [];

    try {
      oldItems = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "[]"
      );
    } catch (error) {
      console.warn("Old item data could not be read.", error);
    }

    if (Array.isArray(oldItems) && oldItems.length) {
      for (const item of oldItems) {
        if (item.image && item.image.startsWith("data:")) {
          try {
            const response = await fetch(item.image);
            item.imageBlob = await response.blob();
          } catch (error) {
            console.warn("Could not migrate an old image.", error);
          }
        }

        delete item.image;

        if (!item.id) {
          item.id = crypto.randomUUID();
        }

        await putItem(item);
      }

      return getAllItems();
    }

    for (const item of sampleItems) {
      await putItem(item);
    }

    return getAllItems();
  }

  // ==========================================
  // 12. GOOGLE DRIVE AUTHENTICATION
  // ==========================================

  function connectGoogleDrive() {
    if (!window.google?.accounts?.oauth2) {
      showToast("Google services are loading. Try again.");
      return;
    }

    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,

      callback: async response => {
        if (response.error || !response.access_token) {
          showToast("Google authentication failed.");
          return;
        }

        googleAccessToken = response.access_token;

        try {
          await ensureDriveFolder();
          await retrieveRemoteImages();

          showToast("Google Drive connected successfully.");
        } catch (error) {
          console.error("Google Drive error:", error);
          showToast(error.message);
        }
      },

      error_callback: error => {
        console.error("Google OAuth error:", error);
        showToast("Google authentication was interrupted.");
      }
    });

    tokenClient.requestAccessToken();
  }

  async function driveRequest(url, options = {}) {
    if (!googleAccessToken) {
      throw new Error("Connect Google Drive first.");
    }

    const response = await fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${googleAccessToken}`
      }
    });

    if (response.status === 401) {
      googleAccessToken = null;
      throw new Error("Session expired. Connect Google Drive again.");
    }

    if (!response.ok) {
      const error = await response.text();

      console.error("Google Drive API error:", error);

      throw new Error("Google Drive request failed.");
    }

    return response;
  }

  // ==========================================
  // 13. GOOGLE DRIVE FOLDER
  // ==========================================

  async function ensureDriveFolder() {
    if (googleDriveFolderId) return;

    const query =
      `name='${DRIVE_FOLDER_NAME}' and ` +
      "mimeType='application/vnd.google-apps.folder' and trashed=false";

    const searchURL =
      "https://www.googleapis.com/drive/v3/files?q=" +
      encodeURIComponent(query) +
      "&fields=files(id,name)&pageSize=10";

    const response = await driveRequest(searchURL);
    const data = await response.json();

    if (data.files?.length) {
      googleDriveFolderId = data.files[0].id;
    } else {
      const createResponse = await driveRequest(
        "https://www.googleapis.com/drive/v3/files?fields=id,name",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            name: DRIVE_FOLDER_NAME,
            mimeType: "application/vnd.google-apps.folder"
          })
        }
      );

      const folder = await createResponse.json();

      googleDriveFolderId = folder.id;
    }

    if (!googleDriveFolderId) {
      throw new Error("Could not create or find your Drive folder.");
    }

    await putSetting("driveFolderId", googleDriveFolderId);
  }

  // ==========================================
  // 14. GOOGLE DRIVE UPLOAD
  // ==========================================

  async function uploadToDrive(blob, filename) {
    if (!googleAccessToken) {
      throw new Error("Connect Google Drive before uploading.");
    }

    if (!googleDriveFolderId) {
      await ensureDriveFolder();
    }

    const boundary = "showroom_upload_boundary";

    const metadata = {
      name: filename,
      mimeType: "image/webp",
      parents: [googleDriveFolderId]
    };

    const multipartBody = new Blob([
      `--${boundary}\r\n`,
      "Content-Type: application/json; charset=UTF-8\r\n\r\n",
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\n`,
      "Content-Type: image/webp\r\n\r\n",
      blob,
      `\r\n--${boundary}--`
    ]);

    const response = await driveRequest(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType",
      {
        method: "POST",
        headers: {
          "Content-Type": `multipart/related; boundary=${boundary}`
        },
        body: multipartBody
      }
    );

    return response.json();
  }

  // ==========================================
  // 15. GOOGLE DRIVE IMAGE RETRIEVAL
  // ==========================================

  async function retrieveDriveImage(fileId) {
    const response = await driveRequest(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
    );

    return response.blob();
  }

  async function retrieveRemoteImages() {
    for (const item of items) {
      if (!item.imageDriveId || item.imageBlob) continue;

      try {
        const blob = await retrieveDriveImage(item.imageDriveId);

        item.imageBlob = blob;

        await putItem(item);

      } catch (error) {
        console.error("Image retrieval failed:", item.name, error);
      }
    }

    if (profileDriveId && !profileImageBlob) {
      try {
        profileImageBlob = await retrieveDriveImage(profileDriveId);

        await putSetting("profileImage", profileImageBlob);

        $("#profileImage").src =
          createImageURL(profileImageBlob);

      } catch (error) {
        console.error("Profile image retrieval failed:", error);
      }
    }

    resetAndRender();
  }

  // ==========================================
  // 16. GALLERY STATISTICS
  // ==========================================

  function updateStats() {
    $("#totalItems").textContent = items.length;

    $("#favoriteCount").textContent =
      items.filter(item => item.favorite).length;

    $("#categoryCount").textContent =
      new Set(items.map(item => item.category)).size;

    $("#allTabCount").textContent = items.length;
  }

  // ==========================================
  // 17. FILTER AND SORT
  // ==========================================

  function getVisibleItems() {
    const term = searchInput.value.trim().toLowerCase();
    const category = categoryFilter.value;

    let result = items.filter(item => {
      const searchableText = [
        item.name,
        item.description,
        item.category,
        item.collection
      ].join(" ").toLowerCase();

      const matchesTerm = searchableText.includes(term);

      const matchesCategory =
        category === "all" || item.category === category;

      const matchesTab =
        currentTab === "all" ||
        (currentTab === "favorites" && item.favorite) ||
        (currentTab === "collections" &&
          Boolean(item.collection?.trim()));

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

  // ==========================================
  // 18. RENDER GALLERY
  // ==========================================

  async function renderGallery() {
    clearGalleryURLs();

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

    const cards = pageItems.map(item => {
      const src = item.imageBlob
        ? createImageURL(item.imageBlob, galleryURLs)
        : "";

      return `
        <article class="item-card" data-id="${safeText(item.id)}">

          <div class="item-image-wrap"
            data-action="view"
            data-id="${safeText(item.id)}">

            <img
              class="item-image"
              src="${src}"
              alt="${safeText(item.name)}"
              loading="lazy"
            >
          </div>

          <div class="item-card-body">

            <div class="item-card-top">

              <h3>${safeText(item.name)}</h3>

              <div class="card-actions">

                <button
                  class="favorite-button ${item.favorite ? "is-favorite" : ""}"
                  type="button"
                  data-action="favorite"
                  data-id="${safeText(item.id)}"
                  aria-label="Toggle favorite"
                >${item.favorite ? "♥" : "♡"}</button>

                <button
                  class="card-menu-button"
                  type="button"
                  data-action="menu"
                  data-id="${safeText(item.id)}"
                  aria-label="Item menu"
                >•••</button>

                <div class="dropdown-menu"
                  data-menu="${safeText(item.id)}">

                  <button type="button"
                    data-action="details"
                    data-id="${safeText(item.id)}">
                    View details
                  </button>

                  <button type="button"
                    data-action="edit"
                    data-id="${safeText(item.id)}">
                    Edit item
                  </button>

                  <button type="button"
                    data-action="delete"
                    data-id="${safeText(item.id)}">
                    Delete item
                  </button>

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

              <span>
                ${safeText(item.collection || "Unsorted")}
              </span>
            </div>

          </div>
        </article>
      `;
    });

    gallery.innerHTML = cards.join("");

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
  }

  function resetAndRender() {
    currentPage = 1;
    renderGallery();
  }

  // ==========================================
  // 19. MODALS
  // ==========================================

  function openModal(modal) {
    if (!modal) return;

    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");

    const input = $(
      "input:not([type=hidden]), textarea, select",
      modal
    );

    if (input) {
      setTimeout(() => input.focus(), 50);
    }
  }

  function closeModal(modal) {
    if (!modal) return;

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

    pendingImage = item?.imageBlob || null;

    $("#imagePreviewWrap").hidden = !pendingImage;

    if (pendingImage) {
      $("#imagePreview").src =
        createImageURL(pendingImage);
    } else {
      $("#imagePreview").removeAttribute("src");
    }

    openModal(itemModal);
  }

  // ==========================================
  // 20. IMAGE SELECTION
  // ==========================================

  $("#itemImage").addEventListener("change", async event => {
    const file = event.target.files[0];

    if (!file) return;

    try {
      pendingImage = await optimizeImage(file);

      $("#imagePreview").src =
        createImageURL(pendingImage);

      $("#imagePreviewWrap").hidden = false;

      showToast("Image optimized successfully.");

    } catch (error) {
      showToast(error.message);
      event.target.value = "";
    }
  });

  // ==========================================
  // 21. SAVE ITEM
  // ==========================================

  itemForm.addEventListener("submit", async event => {
    event.preventDefault();

    const button = $("#saveItemButton");

    button.disabled = true;

    try {
      const id = $("#itemId").value;

      const existing = items.find(item => item.id === id);

      const name = $("#itemName").value.trim();

      if (!name) {
        throw new Error("Please enter an item name.");
      }

      const blob =
        pendingImage ||
        existing?.imageBlob ||
        placeholderArt(name);

      const newItem = {
        id: id || crypto.randomUUID(),
        name,
        description: $("#itemDescription").value.trim(),
        category: $("#itemCategory").value,
        collection: $("#itemCollection").value.trim(),
        favorite: $("#itemFavorite").checked,
        imageBlob: blob,
        imageDriveId: existing?.imageDriveId || null,
        createdAt: existing?.createdAt || Date.now()
      };

      // Save locally first.
      await putItem(newItem);

      const index = items.findIndex(
        item => item.id === newItem.id
      );

      if (index >= 0) {
        items[index] = newItem;
      } else {
        items.unshift(newItem);
      }

      closeModal(itemModal);

      pendingImage = null;

      resetAndRender();

      // Google Drive upload is optional.
      if (googleAccessToken && newItem.imageBlob) {
        try {
          showToast("Uploading image to Google Drive...");

          const uploaded = await uploadToDrive(
            newItem.imageBlob,
            `${newItem.id}.webp`
          );

          newItem.imageDriveId = uploaded.id;

          await putItem(newItem);

          showToast("Item saved and uploaded to Google Drive.");

        } catch (driveError) {
          console.error("Drive upload failed:", driveError);

          showToast(
            "Item saved locally, but Drive upload failed."
          );
        }
      } else {
        showToast("Item saved successfully.");
      }

    } catch (error) {
      console.error("Save item error:", error);

      showToast(error.message || "Could not save item.");

    } finally {
      button.disabled = false;
    }
  });

  // ==========================================
  // 22. GALLERY ACTIONS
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
        if (other !== menu) {
          other.classList.remove("open");
        }
      });

      menu?.classList.toggle("open");
    }

    if (action === "favorite") {
      item.favorite = !item.favorite;

      await putItem(item);

      resetAndRender();
    }

    if (action === "view") {
      const src = item.imageBlob
        ? createImageURL(item.imageBlob)
        : "";

      $("#largeImage").src = src;
      $("#largeImage").alt = item.name;
      $("#imageCaption").textContent = item.name;

      imageViewer.classList.add("show");
      imageViewer.setAttribute("aria-hidden", "false");
    }

    if (action === "edit") {
      openItemModal(item);
    }

    if (action === "details") {
      $("#detailsTitle").textContent = item.name;

      const src = item.imageBlob
        ? createImageURL(item.imageBlob)
        : "";

      $("#detailsContent").innerHTML = `
        <img
          class="details-image"
          src="${src}"
          alt="${safeText(item.name)}"
        >

        <p class="details-copy">
          ${safeText(item.description || "No description.")}
        </p>

        <p class="details-copy">
          <strong>Category:</strong> ${safeText(item.category)}<br>
          <strong>Collection:</strong> ${safeText(item.collection || "Unsorted")}<br>
          <strong>Favorite:</strong> ${item.favorite ? "Yes" : "No"}<br>
          <strong>Online:</strong> ${item.imageDriveId ? "Uploaded to Drive" : "Local only"}
        </p>
      `;

      openModal($("#detailsModal"));
    }

    if (action === "delete") {
      if (confirm(`Delete "${item.name}" from your showroom?`)) {
        await deleteItem(id);

        items = items.filter(entry => entry.id !== id);

        resetAndRender();

        showToast("Item deleted.");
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
  // 23. SEARCH, FILTER AND SORT
  // ==========================================

  searchInput.addEventListener("input", resetAndRender);
  categoryFilter.addEventListener("change", resetAndRender);
  sortItems.addEventListener("change", resetAndRender);

  $$(".tab-button").forEach(button => {
    button.addEventListener("click", () => {
      currentTab = button.dataset.tab;

      $$(".tab-button").forEach(tab => {
        const active = tab === button;

        tab.classList.toggle("active", active);

        tab.setAttribute(
          "aria-selected",
          String(active)
        );
      });

      $("#sectionTitle").textContent =
        currentTab === "all" ? "My items" :
        currentTab === "collections" ? "Collections" :
        "Favorites";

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
  // 24. PAGINATION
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
  // 25. BUTTONS AND MODALS
  // ==========================================

  $("#addItemTopButton").addEventListener("click", () =>
    openItemModal()
  );

  $("#uploadShortcut").addEventListener("click", () =>
    openItemModal()
  );

  $("#emptyAddButton").addEventListener("click", () =>
    openItemModal()
  );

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
  // 26. DARK MODE
  // ==========================================

  function setTheme(theme) {
    const dark = theme === "dark";

    document.body.classList.toggle("dark-mode", dark);

    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");

    $("#themeToggle").textContent = dark ? "☀" : "◐";
  }

  setTheme(localStorage.getItem(THEME_KEY) || "light");

  function toggleTheme() {
    setTheme(
      document.body.classList.contains("dark-mode")
        ? "light"
        : "dark"
    );
  }

  $("#themeToggle").addEventListener("click", toggleTheme);
  $("#sidebarThemeButton").addEventListener("click", toggleTheme);

  // ==========================================
  // 27. PROFILE
  // ==========================================

  async function loadProfile() {
    const saved = await getSetting("profile");

    const profile = saved?.value || {};

    if (profile.name) {
      $("#profileName").textContent = profile.name;
      $("#profileNameInput").value = profile.name;
    }

    const savedImage = await getSetting("profileImage");

    if (savedImage?.value) {
      profileImageBlob = savedImage.value;

      $("#profileImage").src =
        createImageURL(profileImageBlob);
    }

    profileDriveId = profile.imageDriveId || null;
  }

  $("#editProfileButton").addEventListener("click", () => {
    openModal($("#profileModal"));
  });

  $("#profileUpload").addEventListener("change", async event => {
    const file = event.target.files[0];

    if (!file) return;

    try {
      profileImageBlob = await optimizeImage(file);

      $("#profileImage").src =
        createImageURL(profileImageBlob);

      showToast("Profile image selected.");

    } catch (error) {
      showToast(error.message);
    }
  });

  $("#profileForm").addEventListener("submit", async event => {
    event.preventDefault();

    const name =
      $("#profileNameInput").value.trim() || "Your Name";

    try {
      const profile = {
        name,
        imageDriveId: profileDriveId
      };

      if (profileImageBlob) {
        await putSetting("profileImage", profileImageBlob);

        if (googleAccessToken) {
          try {
            showToast("Uploading profile photo...");

            const uploaded = await uploadToDrive(
              profileImageBlob,
              "profile-image.webp"
            );

            profile.imageDriveId = uploaded.id;
            profileDriveId = uploaded.id;

          } catch (error) {
            console.error("Profile upload failed:", error);

            showToast("Profile saved locally. Drive upload failed.");
          }
        }
      }

      await putSetting("profile", profile);

      $("#profileName").textContent = name;

      closeModal($("#profileModal"));

      showToast("Profile saved.");

    } catch (error) {
      console.error("Profile save error:", error);

      showToast(error.message || "Could not save profile.");
    }
  });

  // ==========================================
  // 28. SIDEBAR NAVIGATION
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

      const overviewSection = $("#overviewSection");
      const itemsSection = $("#itemsSection");
      const discoverSection = $("#discoverSection");

      if (section === "discover") {
        overviewSection.hidden = true;
        itemsSection.hidden = true;
        discoverSection.hidden = false;

        loadDiscoverUsers();

      } else if (section === "home") {
        overviewSection.hidden = false;
        itemsSection.hidden = false;
        discoverSection.hidden = true;

        currentTab = "all";

        const allTab = $('.tab-button[data-tab="all"]');
        if (allTab) allTab.click();

      } else {
        overviewSection.hidden = true;
        itemsSection.hidden = false;
        discoverSection.hidden = true;

        currentTab =
          section === "collections" ? "collections" :
          section === "favorites" ? "favorites" : "all";

        const tab = $(
          `.tab-button[data-tab="${currentTab}"]`
        );

        if (tab) tab.click();
      }

      $("#sidebar").classList.remove("open");
    });
  });

  $("#mobileMenuButton").addEventListener("click", () => {
    $("#sidebar").classList.toggle("open");
  });

  $("#settingsButton").addEventListener("click", () => {
    showToast("Use appearance or edit your profile.");
  });

  connectDriveButton.addEventListener("click", connectGoogleDrive);

  // Sharing is not implemented here because a secure, read-only
  // Visitor View publishing flow needs its own data structure.
  shareShowroomButton.addEventListener("click", () => {
    showToast("Visitor View sharing is not configured yet.");
  });

  // ==========================================
  // 29. DISCOVER USERS
  // ==========================================

  let discoverUsers = [];

  async function loadDiscoverUsers() {
    const results = $("#userResults");

    if (!firebaseReady || !firestore) {
      $("#userResultsCount").textContent = "Users unavailable";
      $("#userEmptyState").hidden = false;
      results.innerHTML = "";
      showToast("Firebase is not available.");
      return;
    }

    try {
      results.innerHTML = "<p>Loading users...</p>";

      const snapshot = await firestore
        .collection("users")
        .limit(50)
        .get();

      discoverUsers = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      renderDiscoverUsers();

    } catch (error) {
      console.error("Discover users error:", error);

      results.innerHTML = "";
      $("#userResultsCount").textContent = "Could not load users.";
      $("#userEmptyState").hidden = false;
    }
  }

  function renderDiscoverUsers() {
    const term = $("#userSearchInput").value
      .trim()
      .toLowerCase();

    const currentUser = auth?.currentUser?.uid;

    const filtered = discoverUsers.filter(user => {
      const name = user.displayName || "";

      return user.uid !== currentUser &&
        name.toLowerCase().includes(term);
    });

    $("#userResultsCount").textContent =
      `${filtered.length} users`;

    $("#userEmptyState").hidden = filtered.length !== 0;

    $("#userResults").innerHTML = filtered.map(user => `
      <article class="item-card user-card"
        data-user-id="${safeText(user.uid || user.id)}">

        <div class="item-card-body">
          <div class="item-card-top">
            <h3>${safeText(user.displayName || "Showroom user")}</h3>
          </div>

          <p class="item-description">
            Digital Showroom member
          </p>

          <button
            class="outline-button"
            type="button"
            data-action="view-user"
            data-user-id="${safeText(user.uid || user.id)}">
            View profile
          </button>
        </div>

      </article>
    `).join("");
  }

  $("#userSearchInput").addEventListener("input", renderDiscoverUsers);

  $("#userResults").addEventListener("click", event => {
    const button = event.target.closest("[data-action='view-user']");

    if (!button) return;

    const user = discoverUsers.find(entry =>
      (entry.uid || entry.id) === button.dataset.userId
    );

    if (!user) return;

    $("#publicProfileName").textContent =
      user.displayName || "Showroom user";

    $("#publicProfileDescription").textContent =
      user.description || "Digital Showroom member";

    $("#publicProfileImage").src =
      user.photoURL || "assets/profile/profile.jpg";

    const publicItems = Array.isArray(user.publicItems)
      ? user.publicItems
      : [];

    $("#publicProfileItemCount").textContent =
      publicItems.length;

    $("#publicGallery").innerHTML = publicItems.map(item => `
      <article class="item-card">
        <div class="item-card-body">
          <h3>${safeText(item.name || "Untitled item")}</h3>
          <p class="item-description">
            ${safeText(item.description || "")}
          </p>
        </div>
      </article>
    `).join("");

    $("#publicGalleryEmpty").hidden =
      publicItems.length !== 0;

    $("#userResults").hidden = true;
    $("#userResultsCount").hidden = true;
    $("#userEmptyState").hidden = true;
    $("#publicProfileSection").hidden = false;
  });

  $("#backToUsersButton").addEventListener("click", () => {
    $("#publicProfileSection").hidden = true;
    $("#userResults").hidden = false;
    $("#userResultsCount").hidden = false;

    renderDiscoverUsers();
  });

  // ==========================================
  // 30. KEYBOARD SHORTCUTS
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
      $$(".modal-backdrop.show").forEach(modal => {
        closeModal(modal);
      });

      imageViewer.classList.remove("show");
      imageViewer.setAttribute("aria-hidden", "true");

      $("#sidebar").classList.remove("open");
    }
  });

  // ==========================================
  // 31. INITIALIZATION
  // ==========================================

  async function initialize() {
    if (initialized) return;

    initialized = true;

    try {
      db = await openDatabase();

      items = await migrateOldItems();

      const folder = await getSetting("driveFolderId");

      googleDriveFolderId = folder?.value || null;

      await loadProfile();

      await renderGallery();

      console.log("Digital Showroom initialized.");
      console.log("IndexedDB ready.");

    } catch (error) {
      console.error("Initialization error:", error);

      showToast(
        "Could not initialize storage. Check browser settings."
      );
    }
  }

  // ==========================================
  // 32. AUTHENTICATION — REGISTER
  // ==========================================

  registerForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!firebaseReady) {
      authMessage.textContent =
        "Firebase is unavailable. Please reload the page.";
      return;
    }

    authMessage.textContent = "";

    try {
      const credential = await auth.createUserWithEmailAndPassword(
        registerEmail.value.trim(),
        registerPassword.value
      );

      await firestore
        .collection("users")
        .doc(credential.user.uid)
        .set({
          uid: credential.user.uid,
          displayName: registerName.value.trim(),
          photoURL: "",
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

      authMessage.textContent =
        "Account created successfully!";

      registerForm.reset();

    } catch (error) {
      console.error("Registration error:", error);
      authMessage.textContent = error.message;
    }
  });

  // ==========================================
  // 33. AUTHENTICATION — LOGIN
  // ==========================================

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!firebaseReady) {
      authMessage.textContent =
        "Firebase is unavailable. Please reload the page.";
      return;
    }

    authMessage.textContent = "";

    try {
      await auth.signInWithEmailAndPassword(
        loginEmail.value.trim(),
        loginPassword.value
      );

      authMessage.textContent = "Login successful!";

      loginForm.reset();

    } catch (error) {
      console.error("Login error:", error);
      authMessage.textContent = error.message;
    }
  });

  // ==========================================
  // 34. AUTHENTICATION — LOGOUT
  // ==========================================

  logoutButton.addEventListener("click", async () => {
    if (!firebaseReady) {
      showToast("Firebase is unavailable.");
      return;
    }

    try {
      await auth.signOut();

      showToast("Logged out successfully.");

    } catch (error) {
      console.error("Logout error:", error);
      showToast("Could not log out.");
    }
  });

  // ==========================================
  // 35. AUTHENTICATION — LOGIN STATE
  // ==========================================

  if (firebaseReady) {
    auth.onAuthStateChanged(user => {
      if (user) {
        authSection.hidden = true;
        appShell.hidden = false;

        initialize();

      } else {
        authSection.hidden = false;
        appShell.hidden = true;
      }
    });

  } else {
    authSection.hidden = false;
    appShell.hidden = true;

    authMessage.textContent =
      "Unable to connect to Firebase. Check your internet connection and SDK scripts.";
  }

})();
