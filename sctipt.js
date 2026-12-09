/* DIGITAL SHOWROOM — All interactions */
(() => {
  "use strict";

  const STORAGE_KEY = "digitalShowroomItems_v1";
  const PROFILE_KEY = "digitalShowroomProfile_v1";
  const THEME_KEY = "digitalShowroomTheme_v1";
  const ITEMS_PER_PAGE = 6;

  // GOOGLE DRIVE CONFIGURATION
const GOOGLE_CLIENT_ID = "225519611551-ak5ebt0ns9pe78fsnmll6pjugtuo0fmj.apps.googleusercontent.com";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const gallery = $("#imageGallery");
  const searchInput = $("#searchInput");
  const categoryFilter = $("#categoryFilter");
  const sortItems = $("#sortItems");
  const emptyState = $("#emptyState");
  const itemModal = $("#itemModal");
  const itemForm = $("#itemForm");
  const imageViewer = $("#imageViewer");
  const toast = $("#toast");

  const placeholderArt = (title, color = "#e9eaff") => {
    const safe = String(title || "My item").replace(/[<>&"]/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560" viewBox="0 0 800 560"><rect width="800" height="560" fill="${color}"/><circle cx="650" cy="100" r="150" fill="#ffffff" opacity=".35"/><path d="M0 430 Q190 300 360 430 T800 390 V560 H0Z" fill="#ffffff" opacity=".38"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="38" fill="#515a91">${safe}</text><text x="50%" y="62%" text-anchor="middle" font-family="Arial,sans-serif" font-size="17" fill="#727aa8">ADD YOUR OWN IMAGE</text></svg>`;
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  };

  const sampleItems = [
    { id: "sample-1", name: "Creative workspace", description: "A little inspiration for my everyday projects.", category: "Personal", collection: "Daily inspiration", favorite: true, image: placeholderArt("Creative workspace", "#e7eaff"), createdAt: 3 },
    { id: "sample-2", name: "Art study", description: "A visual study and a work in progress.", category: "Art", collection: "Creative works", favorite: false, image: placeholderArt("Art study", "#f4e9e5"), createdAt: 2 },
    { id: "sample-3", name: "Collectible piece", description: "A special piece from my personal collection.", category: "Collectibles", collection: "My collection", favorite: true, image: placeholderArt("Collectible piece", "#e5f0eb"), createdAt: 1 }
  ];

  let items = loadItems();
  let currentTab = "all";
  let currentPage = 1;
  let pendingImage = "";
  let profileImageData = "";
  let toastTimer;
  let driveAccessToken = "";

  function loadItems() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored === null ? [...sampleItems] : JSON.parse(stored);
    } catch (error) {
      console.warn("Could not read saved items:", error);
      return [...sampleItems];
    }
  }

  function saveItems() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      return true;
    } catch (error) {
      showToast("Storage is full. Try a smaller image.");
      console.error(error);
      return false;
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
  }

  function initializeGoogleDrive() {


async function uploadImageToDrive(file) {
  if (!driveAccessToken) {
    throw new Error("Please connect Google Drive first.");
  }

  const metadata = {
    name: `DigitalShowroom_${Date.now()}_${file.name}`,
    mimeType: file.type
  };

  const formData = new FormData();

  formData.append(
    "metadata",
    new Blob([JSON.stringify(metadata)], {
      type: "application/json"
    })
  );

  formData.append("file", file);

  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${driveAccessToken}`
      },
      body: formData
    }
  );

  if (!response.ok) {
    throw new Error("Google Drive image upload failed.");
  }

  const result = await response.json();

  const permissionResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files/${result.id}/permissions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${driveAccessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        type: "anyone",
        role: "reader"
      })
    }
  );

  if (!permissionResponse.ok) {
    throw new Error("Image uploaded, but sharing permission failed.");
  }

  return result.id;
}


  const tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback: (response) => {
      if (response.error) {
        showToast("Google Drive connection failed.");
        console.error(response);
        return;
      }

      driveAccessToken = response.access_token;
      showToast("Google Drive connected successfully!");
      console.log("Google Drive access token received.");
    }
  });

  tokenClient.requestAccessToken();
}

  function safeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function updateStats() {
    $("#totalItems").textContent = items.length;
    $("#favoriteCount").textContent = items.filter(item => item.favorite).length;
    $("#categoryCount").textContent = new Set(items.map(item => item.category)).size;
    $("#allTabCount").textContent = items.length;
  }

  function getVisibleItems() {
    const term = searchInput.value.trim().toLowerCase();
    const category = categoryFilter.value;
    let result = items.filter(item => {
      const matchesTerm = [item.name, item.description, item.category, item.collection]
        .join(" ").toLowerCase().includes(term);
      const matchesCategory = category === "all" || item.category === category;
      const matchesTab = currentTab === "all" ||
        (currentTab === "favorites" && item.favorite) ||
        (currentTab === "collections" && Boolean(item.collection && item.collection.trim()));
      return matchesTerm && matchesCategory && matchesTab;
    });

    switch (sortItems.value) {
      case "oldest": result.sort((a, b) => a.createdAt - b.createdAt); break;
      case "az": result.sort((a, b) => a.name.localeCompare(b.name)); break;
      case "za": result.sort((a, b) => b.name.localeCompare(a.name)); break;
      default: result.sort((a, b) => b.createdAt - a.createdAt);
    }
    return result;
  }

  function renderGallery() {
    const filtered = getVisibleItems();
    const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
    currentPage = Math.min(currentPage, totalPages);
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    const pageItems = filtered.slice(start, start + ITEMS_PER_PAGE);

    gallery.innerHTML = pageItems.map(item => `
      <article class="item-card" data-id="${safeText(item.id)}">
        <div class="item-image-wrap" data-action="view" data-id="${safeText(item.id)}">
          <img class="item-image" src="${item.image}" alt="${safeText(item.name)}" loading="lazy">
        </div>
        <div class="item-card-body">
          <div class="item-card-top">
            <h3>${safeText(item.name)}</h3>
            <div class="card-actions">
              <button class="favorite-button ${item.favorite ? "is-favorite" : ""}" data-action="favorite" data-id="${safeText(item.id)}" aria-label="Toggle favorite">${item.favorite ? "♥" : "♡"}</button>
              <button class="card-menu-button" data-action="menu" data-id="${safeText(item.id)}" aria-label="Item options">•••</button>
              <div class="dropdown-menu" data-menu="${safeText(item.id)}">
                <button data-action="details" data-id="${safeText(item.id)}">View details</button>
                <button data-action="edit" data-id="${safeText(item.id)}">Edit item</button>
                <button data-action="delete" data-id="${safeText(item.id)}">Delete item</button>
              </div>
            </div>
          </div>
          <p class="item-description">${safeText(item.description || "No description added yet.")}</p>
          <div class="item-meta"><span class="category-pill">${safeText(item.category)}</span><span>${safeText(item.collection || "Unsorted")}</span></div>
        </div>
      </article>
    `).join("");

    emptyState.hidden = filtered.length !== 0;
    gallery.hidden = filtered.length === 0;
    $("#paginationSummary").textContent = filtered.length
      ? `Showing ${start + 1}–${Math.min(start + ITEMS_PER_PAGE, filtered.length)} of ${filtered.length} items`
      : "Showing 0 items";
    $("#pageInfo").textContent = `Page ${currentPage} of ${totalPages}`;
    $("#prevPage").disabled = currentPage === 1;
    $("#nextPage").disabled = currentPage === totalPages;
    updateStats();
  }

  function resetAndRender() {
    currentPage = 1;
    renderGallery();
  }

  function openModal(modal) {
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
    const firstInput = $("input:not([type=hidden]), textarea, select", modal);
    if (firstInput) setTimeout(() => firstInput.focus(), 50);
  }

  function closeModal(modal) {
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
  }

  function openItemModal(item = null) {
    itemForm.reset();
    $("#itemId").value = item?.id || "";
    $("#modalTitle").textContent = item ? "Edit item" : "Add a new item";
    $("#saveItemButton").textContent = item ? "Save changes" : "Save item";
    $("#itemName").value = item?.name || "";
    $("#itemDescription").value = item?.description || "";
    $("#itemCategory").value = item?.category || "Collectibles";
    $("#itemCollection").value = item?.collection || "";
    $("#itemFavorite").checked = Boolean(item?.favorite);
    pendingImage = item?.image || "";
    $("#imagePreviewWrap").hidden = !item?.image;
    if (item?.image) $("#imagePreview").src = item.image;
    openModal(itemModal);
  }

  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) return reject(new Error("Please choose an image file."));
      if (file.size > 3 * 1024 * 1024) return reject(new Error("Image must be 3 MB or smaller."));
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Could not read this image."));
      reader.readAsDataURL(file);
    });
  }

  $("#itemImage").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;

  try {
    pendingImage = await readImage(file);

    $("#imagePreview").src = pendingImage;
    $("#imagePreviewWrap").hidden = false;

    showToast("Image ready. It will upload when you save the item.");
  } catch (error) {
    showToast(error.message);
    event.target.value = "";
  }
});

  itemForm.addEventListener("submit", async event => {
  event.preventDefault();

  const id = $("#itemId").value;
  const existing = items.find(item => item.id === id);
  const name = $("#itemName").value.trim();

  if (!name) return showToast("Please enter an item name.");

  try {
    let image = existing?.image || placeholderArt(name);

    const imageFile = $("#itemImage").files[0];

    if (imageFile) {
      const fileId = await uploadImageToDrive(imageFile);
      image = `https://drive.google.com/uc?export=view&id=${fileId}`;
    }

    const newItem = {
      id: id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
      name,
      description: $("#itemDescription").value.trim(),
      category: $("#itemCategory").value,
      collection: $("#itemCollection").value.trim(),
      favorite: $("#itemFavorite").checked,
      image,
      createdAt: existing?.createdAt || Date.now()
    };

    if (existing) items = items.map(item => item.id === id ? newItem : item);
    else items.unshift(newItem);

    if (saveItems()) {
      closeModal(itemModal);
      resetAndRender();
      showToast(existing ? "Item updated." : "Item added to your showroom.");
    }

  } catch (error) {
    console.error(error);
    showToast(error.message || "Could not save item.");
  }
});

  gallery.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    const item = items.find(entry => entry.id === id);
    if (!item) return;

    if (action === "menu") {
      const menu = $(`[data-menu="${CSS.escape(id)}"]`, gallery);
      $$(".dropdown-menu", gallery).forEach(other => { if (other !== menu) other.classList.remove("open"); });
      menu?.classList.toggle("open");
    }
    if (action === "favorite") {
      item.favorite = !item.favorite;
      saveItems(); renderGallery();
    }
    if (action === "view") {
      $("#largeImage").src = item.image;
      $("#largeImage").alt = item.name;
      $("#imageCaption").textContent = item.name;
      imageViewer.classList.add("show");
      imageViewer.setAttribute("aria-hidden", "false");
    }
    if (action === "edit") openItemModal(item);
    if (action === "details") {
      $("#detailsTitle").textContent = item.name;
      $("#detailsContent").innerHTML = `<img class="details-image" src="${item.image}" alt="${safeText(item.name)}"><p class="details-copy">${safeText(item.description || "No description.")}</p><p class="details-copy"><strong>Category:</strong> ${safeText(item.category)}<br><strong>Collection:</strong> ${safeText(item.collection || "Unsorted")}<br><strong>Favorite:</strong> ${item.favorite ? "Yes" : "No"}</p>`;
      openModal($("#detailsModal"));
    }
    if (action === "delete") {
      if (confirm(`Delete "${item.name}" from your showroom?`)) {
        items = items.filter(entry => entry.id !== id);
        saveItems(); resetAndRender(); showToast("Item deleted.");
      }
    }
  });

  document.addEventListener("click", event => {
    if (!event.target.closest(".card-actions")) {
      $$(".dropdown-menu.open").forEach(menu => menu.classList.remove("open"));
    }
  });

  [searchInput, categoryFilter, sortItems].forEach(control => {
    control.addEventListener(control === searchInput ? "input" : "change", resetAndRender);
  });

  $$(".tab-button").forEach(button => {
    button.addEventListener("click", () => {
      currentTab = button.dataset.tab;
      $$(".tab-button").forEach(tab => {
        const active = tab === button;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      $("#sectionTitle").textContent = currentTab === "all" ? "My items" : currentTab === "collections" ? "Collections" : "Favorites";
      $("#sectionSubtitle").textContent = currentTab === "collections"
        ? "Items that belong to a named collection."
        : currentTab === "favorites" ? "The items you have marked as favorites." : "Browse and organize the things you have collected.";
      resetAndRender();
    });
  });

  $("#prevPage").addEventListener("click", () => { if (currentPage > 1) { currentPage--; renderGallery(); } });
  $("#nextPage").addEventListener("click", () => {
    const pages = Math.max(1, Math.ceil(getVisibleItems().length / ITEMS_PER_PAGE));
    if (currentPage < pages) { currentPage++; renderGallery(); }
  });

  $("#addItemTopButton").addEventListener("click", () => openItemModal());
  $("#uploadShortcut").addEventListener("click", () => openItemModal());
  $("#emptyAddButton").addEventListener("click", () => openItemModal());

  $$("[data-close-modal]").forEach(button => {
    button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop")));
  });
  $$(".modal-backdrop").forEach(backdrop => {
    backdrop.addEventListener("click", event => { if (event.target === backdrop) closeModal(backdrop); });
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

  function setTheme(theme) {
    document.body.classList.toggle("dark-mode", theme === "dark");
    localStorage.setItem(THEME_KEY, theme);
    $("#themeToggle").textContent = theme === "dark" ? "☀" : "◐";
  }
  setTheme(localStorage.getItem(THEME_KEY) || "light");
  $("#themeToggle").addEventListener("click", () => setTheme(document.body.classList.contains("dark-mode") ? "light" : "dark"));
  $("#sidebarThemeButton").addEventListener("click", () => setTheme(document.body.classList.contains("dark-mode") ? "light" : "dark"));

  const profile = (() => {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}"); } catch { return {}; }
  })();
  if (profile.name) {
    $("#profileName").textContent = profile.name;
    $("#profileNameInput").value = profile.name;
  }
  if (profile.image) {
    profileImageData = profile.image;
    $("#profileImage").src = profile.image;
  }
  $("#editProfileButton").addEventListener("click", () => openModal($("#profileModal")));
  $("#profileForm").addEventListener("submit", async event => {
    event.preventDefault();
    const name = $("#profileNameInput").value.trim() || "Your Name";
    const file = $("#profileUpload").files[0];
    try {
      if (file) profileImageData = await readImage(file);
      localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, image: profileImageData }));
      $("#profileName").textContent = name;
      if (profileImageData) $("#profileImage").src = profileImageData;
      closeModal($("#profileModal"));
      showToast("Profile saved.");
    } catch (error) { showToast(error.message); }
  });

  // Sidebar navigation and mobile menu
  $$(".nav-link[data-section]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      $$(".nav-link[data-section]").forEach(nav => nav.classList.toggle("active", nav === link));
      const section = link.dataset.section;
      $("#breadcrumbTitle").textContent = link.textContent.trim();
      if (section === "home") {
        $("#overviewSection").scrollIntoView({ behavior: "smooth" });
        currentTab = "all";
      } else {
        $("#itemsSection").scrollIntoView({ behavior: "smooth" });
        currentTab = section === "collections" ? "collections" : section === "favorites" ? "favorites" : "all";
      }
      const tab = $(`.tab-button[data-tab="${currentTab}"]`);
      if (tab) tab.click();
      $("#sidebar").classList.remove("open");
    });
  });
  $("#mobileMenuButton").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  $("#connectDriveButton").addEventListener("click", () => {
  initializeGoogleDrive();
});

  // Keyboard shortcuts: "/" focuses search; Escape closes overlays.
  document.addEventListener("keydown", event => {
    if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault(); searchInput.focus();
    }
    if (event.key === "Escape") {
      $$(".modal-backdrop.show").forEach(closeModal);
      imageViewer.classList.remove("show");
      imageViewer.setAttribute("aria-hidden", "true");
      $("#sidebar").classList.remove("open");
    }
  });

  renderGallery();
})();
