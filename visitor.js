
/* DIGITAL SHOWROOM — Visitor View */

(() => {
  "use strict";

  // ==========================================
  // 1. SETTINGS
  // ==========================================

  const DB_NAME = "DigitalShowroomDB";
  const DB_VERSION = 1;
  const THEME_KEY = "digitalShowroomTheme_v1";

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];

  // ==========================================
  // 2. ELEMENTS
  // ==========================================

  const gallery = $("#visitorGallery");
  const visitorName = $("#visitorName");
  const profileImage = $("#visitorProfileImage");

  const searchInput = $("#visitorSearch");
  const categoryFilter = $("#visitorCategory");
  const sortItems = $("#visitorSort");
  const emptyState = $("#visitorEmptyState");

  const totalItems = $("#visitorTotalItems");
  const favorites = $("#visitorFavorites");
  const categories = $("#visitorCategories");

  const themeToggle = $("#visitorThemeToggle");

  // ==========================================
  // 3. VARIABLES
  // ==========================================

  let items = [];
  let activeTab = "all";

  const imageURLs = new Set();
  let profileImageURL = null;

  // ==========================================
  // 4. INDEXEDDB
  // ==========================================

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onsuccess = () => resolve(request.result);

      request.onerror = () => reject(request.error);
    });
  }

  async function getStoreData(storeName) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(storeName)) {
        db.close();
        resolve([]);
        return;
      }

      const transaction = db.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).getAll();

      request.onsuccess = () => {
        resolve(request.result);
        db.close();
      };

      request.onerror = () => {
        reject(request.error);
        db.close();
      };
    });
  }

  async function getSetting(key) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains("settings")) {
        db.close();
        resolve(null);
        return;
      }

      const transaction = db.transaction("settings", "readonly");
      const request = transaction.objectStore("settings").get(key);

      request.onsuccess = () => {
        resolve(request.result || null);
        db.close();
      };

      request.onerror = () => {
        reject(request.error);
        db.close();
      };
    });
  }

  // ==========================================
  // 5. PROFILE
  // ==========================================

  async function loadProfile() {
    try {
      const savedProfile = await getSetting("profile");
      const profile = savedProfile?.value || {};

      visitorName.textContent =
        profile.name || "Showroom Owner";

      const savedImage = await getSetting("profileImage");
      const blob = savedImage?.value;

      if (blob instanceof Blob) {
        if (profileImageURL) {
          URL.revokeObjectURL(profileImageURL);
        }

        profileImageURL = URL.createObjectURL(blob);
        profileImage.src = profileImageURL;
      }

    } catch (error) {
      console.error("Profile loading error:", error);
    }
  }

  // ==========================================
  // 6. LOAD ITEMS
  // ==========================================

  async function loadItems() {
    try {
      items = await getStoreData("items");

      populateCategories();
      updateStats();
      renderGallery();

    } catch (error) {
      console.error("Item loading error:", error);
      gallery.textContent = "Unable to load showroom items.";
    }
  }

  // ==========================================
  // 7. STATISTICS
  // ==========================================

  function updateStats() {
    totalItems.textContent = items.length;

    favorites.textContent =
      items.filter(item => item.favorite).length;

    categories.textContent =
      new Set(
        items.map(item => item.category).filter(Boolean)
      ).size;
  }

  // ==========================================
  // 8. CATEGORY FILTER
  // ==========================================

  function populateCategories() {
    const current = categoryFilter.value || "all";

    const uniqueCategories = [
      ...new Set(
        items.map(item => item.category).filter(Boolean)
      )
    ].sort();

    categoryFilter.innerHTML =
      '<option value="all">All categories</option>';

    uniqueCategories.forEach(category => {
      const option = document.createElement("option");

      option.value = category;
      option.textContent = category;

      categoryFilter.appendChild(option);
    });

    categoryFilter.value =
      uniqueCategories.includes(current) ? current : "all";
  }

  // ==========================================
  // 9. SEARCH, FILTER AND SORT
  // ==========================================

  function getVisibleItems() {
    let result = [...items];

    const search = searchInput.value.trim().toLowerCase();
    const category = categoryFilter.value;

    if (search) {
      result = result.filter(item => {
        const searchableText = [
          item.name,
          item.description,
          item.category,
          item.collection
        ].join(" ").toLowerCase();

        return searchableText.includes(search);
      });
    }

    if (category !== "all") {
      result = result.filter(
        item => item.category === category
      );
    }

    if (activeTab === "favorites") {
      result = result.filter(item => item.favorite);
    }

    if (activeTab === "collections") {
      result = result.filter(
        item => Boolean(item.collection?.trim())
      );
    }

    switch (sortItems.value) {
      case "oldest":
        result.sort(
          (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
        );
        break;

      case "az":
        result.sort(
          (a, b) => (a.name || "").localeCompare(b.name || "")
        );
        break;

      case "za":
        result.sort(
          (a, b) => (b.name || "").localeCompare(a.name || "")
        );
        break;

      default:
        result.sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );
    }

    return result;
  }

  // ==========================================
  // 10. IMAGE URL MANAGEMENT
  // ==========================================

  function clearImageURLs() {
    imageURLs.forEach(url => URL.revokeObjectURL(url));
    imageURLs.clear();
  }

  // ==========================================
  // 11. GALLERY
  // ==========================================

  function renderGallery() {
    clearImageURLs();
    gallery.innerHTML = "";

    const visibleItems = getVisibleItems();

    visibleItems.forEach(item => {
      const card = document.createElement("article");
      card.className = "item-card";

      // Image container
      const imageWrap = document.createElement("div");
      imageWrap.className = "item-image-wrap";

      if (item.imageBlob instanceof Blob) {
        const image = document.createElement("img");
        const url = URL.createObjectURL(item.imageBlob);

        imageURLs.add(url);

        image.className = "item-image";
        image.src = url;
        image.alt = item.name || "Showroom item";
        image.loading = "lazy";

        imageWrap.appendChild(image);
      }

      // Card content
      const body = document.createElement("div");
      body.className = "item-card-body";

      const top = document.createElement("div");
      top.className = "item-card-top";

      const title = document.createElement("h3");
      title.textContent = item.name || "Untitled";

      top.appendChild(title);

      const description = document.createElement("p");
      description.className = "item-description";
      description.textContent =
        item.description || "No description added yet.";

      const meta = document.createElement("div");
      meta.className = "item-meta";

      const category = document.createElement("span");
      category.className = "category-pill";
      category.textContent = item.category || "Other";

      const collection = document.createElement("span");
      collection.textContent = item.collection || "Unsorted";

      meta.append(category, collection);

      body.append(top, description, meta);
      card.append(imageWrap, body);

      gallery.appendChild(card);
    });

    emptyState.hidden = visibleItems.length !== 0;
    gallery.hidden = visibleItems.length === 0;
  }

  // ==========================================
  // 12. SEARCH EVENTS
  // ==========================================

  searchInput.addEventListener("input", renderGallery);

  categoryFilter.addEventListener("change", renderGallery);

  sortItems.addEventListener("change", renderGallery);

  // ==========================================
  // 13. TAB NAVIGATION
  // ==========================================

  $$("[data-filter]").forEach(button => {
    button.addEventListener("click", () => {
      activeTab = button.dataset.filter;

      updateActiveTab();
      renderGallery();
    });
  });

  function updateActiveTab() {
    $$("[data-filter]").forEach(tab => {
      tab.classList.toggle(
        "active",
        tab.dataset.filter === activeTab
      );
    });
  }

  // ==========================================
  // 14. SIDEBAR NAVIGATION
  // ==========================================

  $$(".side-nav a").forEach(link => {
    link.addEventListener("click", () => {
      $$(".side-nav a").forEach(nav => {
        nav.classList.toggle("active", nav === link);
      });

      const destination = link.getAttribute("href");

      if (destination === "#collections") {
        activeTab = "collections";
        updateActiveTab();
        renderGallery();
      }

      if (destination === "#items") {
        activeTab = "all";
        updateActiveTab();
        renderGallery();
      }
    });
  });

  // ==========================================
  // 15. DARK MODE
  // ==========================================

  function setTheme(theme) {
    const isDark = theme === "dark";

    document.body.classList.toggle("dark-mode", isDark);

    document.documentElement.style.colorScheme =
      isDark ? "dark" : "light";

    themeToggle.textContent = isDark ? "☀" : "◐";

    localStorage.setItem(THEME_KEY, theme);
  }

  function toggleTheme() {
    const isDark =
      document.body.classList.contains("dark-mode");

    setTheme(isDark ? "light" : "dark");
  }

  themeToggle.addEventListener("click", toggleTheme);

  // ==========================================
  // 16. INITIALIZATION
  // ==========================================

  async function initialize() {
    try {
      const savedTheme =
        localStorage.getItem(THEME_KEY) || "light";

      setTheme(savedTheme);

      await loadProfile();
      await loadItems();

      console.log("Visitor View initialized.");

    } catch (error) {
      console.error("Visitor initialization error:", error);
    }
  }

  initialize();

  // ==========================================
  // 17. CLEANUP
  // ==========================================

  window.addEventListener("pagehide", () => {
    clearImageURLs();

    if (profileImageURL) {
      URL.revokeObjectURL(profileImageURL);
    }
  });

})();
