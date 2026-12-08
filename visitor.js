
/* DIGITAL SHOWROOM — Public Visitor View */

(() => {
  "use strict";

  // ==========================================
  // 1. SETTINGS
  // ==========================================

  const THEME_KEY = "digitalShowroomTheme_v1";
  const DEFAULT_SHOWROOM_ID = "1C8mH3x3fnINXiBeC7eoZWgwwo3Fx7BwX";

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
  // 3. BACKUP SHOWROOM DATA
  // ==========================================

  const backupShowroomData = {
    version: 1,
    type: "digital-showroom",

    profile: {
      name: "Arjay Egoc",
      imageDriveId: "1650kOotaohMIefwJeHgG_pcHrmpBBYyu",
      imageUrl:
        "https://drive.google.com/thumbnail?id=1650kOotaohMIefwJeHgG_pcHrmpBBYyu&sz=w1600"
    },

    items: [
      {
        id: "2ce9d77d-292d-4e6f-b4ff-bf31a0bd7dec",
        name: "SM Sini",
        description: "",
        category: "Personal",
        collection: "",
        favorite: false,
        createdAt: 1796653947332,
        imageDriveId: "1Y8n12t6tDjuVA_gp4xIa3kJPoNQM43On",
        imageUrl:
          "https://drive.google.com/thumbnail?id=1Y8n12t6tDjuVA_gp4xIa3kJPoNQM43On&sz=w1600"
      },
      {
        id: "2fe2ae6d-4e3f-43eb-9dc7-1a581f700015",
        name: "Picture Party",
        description: "Photo of as celebrating Charismas party.",
        category: "Personal",
        collection: "Daily inspiration",
        favorite: false,
        createdAt: 1796653874404,
        imageDriveId: "1ZxKEK51rWUqNgrmho6sPqANpkz8bV7IU",
        imageUrl:
          "https://drive.google.com/thumbnail?id=1ZxKEK51rWUqNgrmho6sPqANpkz8bV7IU&sz=w1600"
      },
      {
        id: "65365175-b3e1-4df7-8048-3b1a255c6fae",
        name: "Picture Of SL",
        description: "",
        category: "Other",
        collection: "",
        favorite: false,
        createdAt: 1796653655940,
        imageDriveId: "1nhLOhfBpe-c85OSqvAsDrfvyp22nvois",
        imageUrl:
          "https://drive.google.com/thumbnail?id=1nhLOhfBpe-c85OSqvAsDrfvyp22nvois&sz=w1600"
      }
    ]
  };

  // ==========================================
  // 4. VARIABLES
  // ==========================================

  let items = [];
  let activeTab = "all";
  let showroomData = null;

  // ==========================================
  // 5. SHOWROOM LINK
  // ==========================================

  function getShowroomId() {
    const params = new URLSearchParams(window.location.search);
    return params.get("showroom") || DEFAULT_SHOWROOM_ID;
  }

  // ==========================================
  // 6. LOAD PUBLIC SHOWROOM DATA
  // ==========================================

  async function fetchShowroomData() {
    const showroomId = getShowroomId();

    const urls = [
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(showroomId)}?alt=media`,
      `https://drive.google.com/uc?export=download&id=${encodeURIComponent(showroomId)}`
    ];

    for (const url of urls) {
      try {
        const response = await fetch(url, {
          method: "GET",
          cache: "no-store"
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        if (
          data.type === "digital-showroom" &&
          Array.isArray(data.items)
        ) {
          console.log("Latest showroom data loaded from Google Drive.");
          return data;
        }

      } catch (error) {
        console.warn("Google Drive loading failed:", error);
      }
    }

    console.warn("Using backup showroom data.");
    return backupShowroomData;
  }

  // ==========================================
  // 7. IMAGE URL MANAGEMENT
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

    if (!id) {
      return imageUrl ? [imageUrl] : [];
    }

    return [
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`,
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w1600`,
      `https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`
    ];
  }

  function applyImageFallback(image, candidates, onUnavailable) {
    let currentIndex = 0;

    image.onerror = () => {
      if (currentIndex < candidates.length) {
        image.src = candidates[currentIndex++];
      } else {
        image.removeAttribute("src");

        if (onUnavailable) {
          onUnavailable();
        }
      }
    };

    if (candidates.length > 0) {
      image.src = candidates[currentIndex++];
    } else if (onUnavailable) {
      onUnavailable();
    }
  }

  // ==========================================
  // 8. PROFILE
  // ==========================================

  function loadProfile(data) {
    const profile = data.profile || {};

    if (visitorName) {
      visitorName.textContent = profile.name || "Showroom Owner";
    }

    if (!profileImage) return;

    const candidates = getImageCandidates(
      profile.imageUrl,
      profile.imageDriveId
    );

    profileImage.alt = profile.name
      ? `${profile.name}'s profile picture`
      : "Showroom profile picture";

    profileImage.removeAttribute("src");

    if (candidates.length > 0) {
      profileImage.classList.remove("image-unavailable");

      applyImageFallback(profileImage, candidates, () => {
        profileImage.removeAttribute("src");
        profileImage.classList.add("image-unavailable");

        console.warn("Original profile image could not be loaded.");
      });
    } else {
      profileImage.classList.add("image-unavailable");
    }
  }

  // ==========================================
  // 9. LOAD ITEMS
  // ==========================================

  function loadItems(data) {
    items = (data.items || []).map(item => ({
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
  // 10. STATISTICS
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
        new Set(items.map(item => item.category).filter(Boolean)).size;
    }
  }

  // ==========================================
  // 11. CATEGORY FILTER
  // ==========================================

  function populateCategories() {
    if (!categoryFilter) return;

    const current = categoryFilter.value || "all";

    const uniqueCategories = [
      ...new Set(items.map(item => item.category).filter(Boolean))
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
  // 12. SEARCH, FILTER AND SORT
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
      result = result.filter(item => item.category === category);
    }

    if (activeTab === "favorites") {
      result = result.filter(item => item.favorite);
    }

    if (activeTab === "collections") {
      result = result.filter(item => Boolean(item.collection?.trim()));
    }

    const getTime = value => {
      if (!value) return 0;

      const number = Number(value);

      if (Number.isFinite(number)) return number;

      const date = new Date(value).getTime();

      return Number.isFinite(date) ? date : 0;
    };

    switch (sortItems?.value) {
      case "oldest":
        result.sort((a, b) =>
          getTime(a.createdAt) - getTime(b.createdAt)
        );
        break;

      case "az":
        result.sort((a, b) =>
          (a.name || "").localeCompare(b.name || "")
        );
        break;

      case "za":
        result.sort((a, b) =>
          (b.name || "").localeCompare(a.name || "")
        );
        break;

      default:
        result.sort((a, b) =>
          getTime(b.createdAt) - getTime(a.createdAt)
        );
    }

    return result;
  }

  // ==========================================
  // 13. GALLERY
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

      const image = document.createElement("img");

      image.className = "item-image";
      image.alt = item.name || "Showroom item";
      image.loading = "lazy";
      image.decoding = "async";

      imageWrap.appendChild(image);

      applyImageFallback(
        image,
        item.imageCandidates || [],
        () => {
          imageWrap.classList.add("image-unavailable");
          image.removeAttribute("src");

          console.warn(`Original image unavailable: ${item.name}`);
        }
      );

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

    if (emptyState) {
      emptyState.hidden = visibleItems.length !== 0;
    }

    gallery.hidden = visibleItems.length === 0;
  }

  // ==========================================
  // 14. SEARCH EVENTS
  // ==========================================

  searchInput?.addEventListener("input", renderGallery);
  categoryFilter?.addEventListener("change", renderGallery);
  sortItems?.addEventListener("change", renderGallery);

  // ==========================================
  // 15. TAB NAVIGATION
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
  // 16. SIDEBAR NAVIGATION
  // ==========================================

  $$(".side-nav a").forEach(link => {
    link.addEventListener("click", () => {
      $$(".side-nav a").forEach(nav => {
        nav.classList.toggle("active", nav === link);
      });

      const destination = link.getAttribute("href");

      if (destination === "#collections") {
        activeTab = "collections";
      } else if (
        destination === "#items" ||
        destination === "#home"
      ) {
        activeTab = "all";
      } else if (destination === "#favorites") {
        activeTab = "favorites";
      }

      updateActiveTab();
      renderGallery();
    });
  });

  // ==========================================
  // 17. DARK MODE
  // ==========================================

  function setTheme(theme) {
    const isDark = theme === "dark";

    document.body.classList.toggle("dark-mode", isDark);

    document.documentElement.style.colorScheme =
      isDark ? "dark" : "light";

    if (themeToggle) {
      themeToggle.textContent = isDark ? "☀" : "◐";
    }

    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      console.warn("Theme preference could not be saved.", error);
    }
  }

  function toggleTheme() {
    const isDark = document.body.classList.contains("dark-mode");

    setTheme(isDark ? "light" : "dark");
  }

  themeToggle?.addEventListener("click", toggleTheme);

  // ==========================================
  // 18. ERROR DISPLAY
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

    if (emptyState) emptyState.hidden = true;

    if (totalItems) totalItems.textContent = "0";
    if (favorites) favorites.textContent = "0";
    if (categories) categories.textContent = "0";
  }

  // ==========================================
  // 19. INITIALIZATION
  // ==========================================

  async function initialize() {
    try {
      let savedTheme = "light";

      try {
        savedTheme = localStorage.getItem(THEME_KEY) || "light";
      } catch (error) {
        console.warn("Could not read saved theme.", error);
      }

      setTheme(savedTheme);

      showroomData = await fetchShowroomData();

      if (
        !showroomData ||
        !Array.isArray(showroomData.items)
      ) {
        throw new Error("Invalid showroom data.");
      }

      loadProfile(showroomData);
      loadItems(showroomData);

      console.log("Public Visitor View initialized.");
      console.log("Loaded items:", items.length);

    } catch (error) {
      console.error("Visitor initialization error:", error);

      showLoadError(
        "Unable to display this showroom. Please try again later."
      );
    }
  }

  initialize();

})();
