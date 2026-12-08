
/* DIGITAL SHOWROOM — Public Visitor View */

(() => {
  "use strict";

  // ==========================================
  // 1. SETTINGS
  // ==========================================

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
  let showroomData = null;

  const imageURLs = new Set();

  // ==========================================
  // 4. SHOWROOM LINK
  // ==========================================

  function getShowroomId() {
    const params = new URLSearchParams(window.location.search);
    return params.get("showroom");
  }

  // ==========================================
  // 5. LOAD PUBLIC SHOWROOM DATA
  // ==========================================

  async function fetchShowroomData() {
    const showroomId = getShowroomId();

    if (!showroomId) {
      throw new Error("Missing showroom ID in the link.");
    }

    const urls = [
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(showroomId)}?alt=media`,
      `https://drive.google.com/uc?export=download&id=${encodeURIComponent(showroomId)}`
    ];

    let lastError = null;

    for (const url of urls) {
      try {
        const response = await fetch(url);

        if (!response.ok) {
          throw new Error(
            `Unable to load showroom data (${response.status}).`
          );
        }

        const text = await response.text();
        const data = JSON.parse(text);

        if (
          data.type !== "digital-showroom" ||
          !Array.isArray(data.items)
        ) {
          throw new Error("Invalid showroom data.");
        }

        return data;

      } catch (error) {
        console.error("Showroom source error:", error);
        lastError = error;
      }
    }

    throw lastError || new Error("Unable to load showroom.");
  }

  // ==========================================
  // 6. IMAGE URL MANAGEMENT
  // ==========================================

  function getDriveFileId(url) {
    if (!url) return "";

    try {
      const parsed = new URL(url);

      return (
        parsed.searchParams.get("id") ||
        parsed.pathname.match(/\/d\/([^/]+)/)?.[1] ||
        ""
      );

    } catch {
      return "";
    }
  }

  function getImageCandidates(imageUrl, driveId) {
    const id = driveId || getDriveFileId(imageUrl);

    const candidates = [];

    // First: Direct Google Drive image URL
    if (id) {
      candidates.push(
        `https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`
      );
    }

    // Second: Original image URL
    if (imageUrl) {
      candidates.push(imageUrl);
    }

    // Third: Google Drive thumbnail
    if (id) {
      candidates.push(
        `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`
      );
    }

    return [...new Set(candidates)];
  }

  function applyImageFallback(
    image,
    candidates,
    onUnavailable
  ) {
    let currentIndex = 0;

    function tryNextImage() {
      if (currentIndex >= candidates.length) {
        if (onUnavailable) {
          onUnavailable();
        }

        return;
      }

      const nextURL = candidates[currentIndex];
      currentIndex++;

      image.src = nextURL;
    }

    image.onerror = tryNextImage;

    tryNextImage();
  }

  function clearImageURLs() {
    imageURLs.forEach(url => {
      URL.revokeObjectURL(url);
    });

    imageURLs.clear();
  }

  // ==========================================
  // 7. PROFILE
  // ==========================================

  function loadProfile(data) {
    const profile = data.profile || {};

    if (visitorName) {
      visitorName.textContent =
        profile.name || "Showroom Owner";
    }

    if (profileImage && profile.imageUrl) {
      profileImage.alt = profile.name
        ? `${profile.name}'s profile picture`
        : "Showroom profile picture";

      const candidates = getImageCandidates(
        profile.imageUrl,
        profile.imageDriveId
      );

      applyImageFallback(
        profileImage,
        candidates,
        () => {
          profileImage.removeAttribute("src");
        }
      );
    }
  }

  // ==========================================
  // 8. LOAD ITEMS
  // ==========================================

  function loadItems(data) {
    items = data.items.map(item => ({
      ...item,

      imageCandidates: getImageCandidates(
        item.imageUrl,
        item.imageDriveId
      )
    }));

    populateCategories();
    updateStats();
    renderGallery();
  }

  // ==========================================
  // 9. STATISTICS
  // ==========================================

  function updateStats() {
    if (totalItems) {
      totalItems.textContent = items.length;
    }

    if (favorites) {
      favorites.textContent =
        items.filter(item => item.favorite).length;
    }

    if (categories) {
      categories.textContent =
        new Set(
          items.map(item => item.category).filter(Boolean)
        ).size;
    }
  }

  // ==========================================
  // 10. CATEGORY FILTER
  // ==========================================

  function populateCategories() {
    if (!categoryFilter) return;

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
      uniqueCategories.includes(current)
        ? current
        : "all";
  }

  // ==========================================
  // 11. SEARCH, FILTER AND SORT
  // ==========================================

  function getVisibleItems() {
    let result = [...items];

    const search = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    const category = categoryFilter
      ? categoryFilter.value
      : "all";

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
      result = result.filter(
        item => item.favorite
      );
    }

    if (activeTab === "collections") {
      result = result.filter(
        item => Boolean(item.collection?.trim())
      );
    }

    const getTime = value => {
      if (!value) return 0;

      const number = Number(value);

      if (Number.isFinite(number)) {
        return number;
      }

      const date = new Date(value).getTime();

      return Number.isFinite(date) ? date : 0;
    };

    switch (sortItems?.value) {
      case "oldest":
        result.sort(
          (a, b) =>
            getTime(a.createdAt) - getTime(b.createdAt)
        );
        break;

      case "az":
        result.sort(
          (a, b) =>
            (a.name || "").localeCompare(b.name || "")
        );
        break;

      case "za":
        result.sort(
          (a, b) =>
            (b.name || "").localeCompare(a.name || "")
        );
        break;

      default:
        result.sort(
          (a, b) =>
            getTime(b.createdAt) - getTime(a.createdAt)
        );
    }

    return result;
  }

  // ==========================================
  // 12. GALLERY
  // ==========================================

  function renderGallery() {
    if (!gallery) return;

    gallery.innerHTML = "";

    const visibleItems = getVisibleItems();

    visibleItems.forEach(item => {
      const card = document.createElement("article");
      card.className = "item-card";

      // Image container
      const imageWrap = document.createElement("div");
      imageWrap.className = "item-image-wrap";

      if (item.imageCandidates.length > 0) {
        const image = document.createElement("img");

        image.className = "item-image";
        image.alt = item.name || "Showroom item";
        image.loading = "lazy";

        applyImageFallback(
          image,
          item.imageCandidates,
          () => {
            imageWrap.classList.add("image-unavailable");
            image.remove();
          }
        );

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
      collection.textContent =
        item.collection || "Unsorted";

      meta.append(category, collection);

      body.append(top, description, meta);
      card.append(imageWrap, body);

      gallery.appendChild(card);
    });

    if (emptyState) {
      emptyState.hidden = visibleItems.length !== 0;
    }

    gallery.hidden = visibleItems.length === 0;
  }

  // ==========================================
  // 13. SEARCH EVENTS
  // ==========================================

  searchInput?.addEventListener(
    "input",
    renderGallery
  );

  categoryFilter?.addEventListener(
    "change",
    renderGallery
  );

  sortItems?.addEventListener(
    "change",
    renderGallery
  );

  // ==========================================
  // 14. TAB NAVIGATION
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
  // 15. SIDEBAR NAVIGATION
  // ==========================================

  $$(".side-nav a").forEach(link => {
    link.addEventListener("click", () => {
      $$(".side-nav a").forEach(nav => {
        nav.classList.toggle(
          "active",
          nav === link
        );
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

      if (destination === "#favorites") {
        activeTab = "favorites";
        updateActiveTab();
        renderGallery();
      }
    });
  });

  // ==========================================
  // 16. DARK MODE
  // ==========================================

  function setTheme(theme) {
    const isDark = theme === "dark";

    document.body.classList.toggle(
      "dark-mode",
      isDark
    );

    document.documentElement.style.colorScheme =
      isDark ? "dark" : "light";

    if (themeToggle) {
      themeToggle.textContent =
        isDark ? "☀" : "◐";
    }

    localStorage.setItem(THEME_KEY, theme);
  }

  function toggleTheme() {
    const isDark =
      document.body.classList.contains("dark-mode");

    setTheme(isDark ? "light" : "dark");
  }

  themeToggle?.addEventListener(
    "click",
    toggleTheme
  );

  // ==========================================
  // 17. ERROR DISPLAY
  // ==========================================

  function showLoadError(message) {
    if (gallery) {
      gallery.innerHTML = "";
      gallery.hidden = false;

      const error = document.createElement("p");
      error.className = "visitor-error";
      error.textContent = message;

      gallery.appendChild(error);
    }

    if (emptyState) {
      emptyState.hidden = true;
    }

    if (totalItems) {
      totalItems.textContent = "0";
    }

    if (favorites) {
      favorites.textContent = "0";
    }

    if (categories) {
      categories.textContent = "0";
    }
  }

  // ==========================================
  // 18. INITIALIZATION
  // ==========================================

  async function initialize() {
    try {
      const savedTheme =
        localStorage.getItem(THEME_KEY) || "light";

      setTheme(savedTheme);

      showroomData = await fetchShowroomData();

      loadProfile(showroomData);
      loadItems(showroomData);

      console.log(
        "Public Visitor View initialized."
      );

    } catch (error) {
      console.error(
        "Visitor initialization error:",
        error
      );

      showLoadError(
        "Unable to load this showroom. Please check the link or try again later."
      );
    }
  }

  initialize();

  // ==========================================
  // 19. CLEANUP
  // ==========================================

  window.addEventListener("pagehide", () => {
    clearImageURLs();
  });

})();
