
/* DIGITAL SHOWROOM — VISITOR VIEW */

(() => {
  "use strict";

  // ==========================================
  // 1. SETTINGS
  // ==========================================

  const SHOWROOM_FILE_ID = "1C8mH3x3fnINXiBeC7eoZWgwwo3Fx7BwX";

  const MANIFEST_URL =
    `https://drive.google.com/uc?export=download&id=${SHOWROOM_FILE_ID}`;

  const THEME_KEY = "digitalShowroomTheme_v1";

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];

  // ==========================================
  // 2. ELEMENTS
  // ==========================================

  const profileImage = $("#visitorProfileImage");
  const visitorName = $("#visitorName");

  const totalItems = $("#visitorTotalItems");
  const favoritesCount = $("#visitorFavorites");
  const categoriesCount = $("#visitorCategories");

  const gallery = $("#visitorGallery");
  const emptyState = $("#visitorEmptyState");

  const searchInput = $("#visitorSearch");
  const categorySelect = $("#visitorCategory");
  const sortSelect = $("#visitorSort");

  const themeToggle = $("#visitorThemeToggle");

  // ==========================================
  // 3. SHOWROOM DATA
  // ==========================================

  let showroomData = {
    profile: {},
    items: []
  };

  let activeFilter = "all";

  // ==========================================
  // 4. GOOGLE DRIVE IMAGE URLS
  // ==========================================

  function extractDriveId(value) {
    if (!value) return "";

    const text = String(value);

    const patterns = [
      /\/file\/d\/([a-zA-Z0-9_-]+)/,
      /[?&]id=([a-zA-Z0-9_-]+)/,
      /\/d\/([a-zA-Z0-9_-]+)/
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) return match[1];
    }

    return "";
  }

  function getImageCandidates(item) {
    const candidates = [];

    const driveId =
      item?.imageDriveId ||
      extractDriveId(item?.imageUrl) ||
      extractDriveId(item?.image) ||
      "";

    if (driveId) {
      candidates.push(
        `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`
      );

      candidates.push(
        `https://lh3.googleusercontent.com/d/${driveId}=w1600`
      );

      candidates.push(
        `https://drive.google.com/uc?export=view&id=${driveId}`
      );
    }

    // Use the saved image URL if available.
    if (item?.imageUrl && !candidates.includes(item.imageUrl)) {
      candidates.push(item.imageUrl);
    }

    if (item?.image && !candidates.includes(item.image)) {
      candidates.push(item.image);
    }

    return [...new Set(candidates)];
  }

  function setImage(imageElement, item) {
    if (!imageElement) return;

    const candidates = getImageCandidates(item);

    imageElement.removeAttribute("src");
    imageElement.alt = item?.name || "Showroom image";
    imageElement.loading = "lazy";
    imageElement.referrerPolicy = "no-referrer";

    if (!candidates.length) {
      imageElement.hidden = true;
      return;
    }

    imageElement.hidden = false;

    let currentIndex = 0;

    imageElement.onerror = () => {
      currentIndex++;

      if (currentIndex < candidates.length) {
        imageElement.src = candidates[currentIndex];
      } else {
        // Do not show an unrelated or default image.
        imageElement.removeAttribute("src");
        imageElement.hidden = true;
      }
    };

    imageElement.src = candidates[currentIndex];
  }

  // ==========================================
  // 5. LOAD PUBLISHED SHOWROOM
  // ==========================================

  async function loadShowroomData() {
    try {
      const response = await fetch(MANIFEST_URL, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("Unable to load published showroom.");
      }

      const data = await response.json();

      if (
        data.type !== "digital-showroom" ||
        !Array.isArray(data.items)
      ) {
        throw new Error("Invalid showroom data.");
      }

      showroomData = data;

      renderShowroom();

    } catch (error) {
      console.error("Showroom loading error:", error);

      showLoadError();
    }
  }

  // ==========================================
  // 6. ERROR DISPLAY
  // ==========================================

  function showLoadError() {
    if (gallery) {
      gallery.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">!</div>
          <h3>Unable to load showroom</h3>
          <p>
            Please check the published showroom link
            and try again later.
          </p>
        </div>
      `;
    }

    if (totalItems) totalItems.textContent = "0";
    if (favoritesCount) favoritesCount.textContent = "0";
    if (categoriesCount) categoriesCount.textContent = "0";

    if (visitorName) {
      visitorName.textContent = "Showroom Owner";
    }

    if (profileImage) {
      profileImage.removeAttribute("src");
    }
  }

  // ==========================================
  // 7. PROFILE
  // ==========================================

  function renderProfile() {
    const profile = showroomData.profile || {};

    if (visitorName) {
      visitorName.textContent =
        profile.name || "Showroom Owner";
    }

    if (profileImage) {
      setImage(profileImage, {
        imageDriveId: profile.imageDriveId,
        imageUrl: profile.imageUrl,
        name: profile.name || "Profile picture"
      });
    }
  }

  // ==========================================
  // 8. STATISTICS
  // ==========================================

  function renderStatistics() {
    const items = showroomData.items || [];

    const favorites = items.filter(item => item.favorite);

    const categories = new Set(
      items
        .map(item => item.category)
        .filter(Boolean)
    );

    if (totalItems) {
      totalItems.textContent = items.length;
    }

    if (favoritesCount) {
      favoritesCount.textContent = favorites.length;
    }

    if (categoriesCount) {
      categoriesCount.textContent = categories.size;
    }
  }

  // ==========================================
  // 9. CATEGORY FILTER
  // ==========================================

  function renderCategories() {
    if (!categorySelect) return;

    const currentValue = categorySelect.value || "all";

    const categories = [
      ...new Set(
        showroomData.items
          .map(item => item.category)
          .filter(Boolean)
      )
    ].sort((a, b) => a.localeCompare(b));

    categorySelect.innerHTML = `
      <option value="all">All categories</option>
    `;

    categories.forEach(category => {
      const option = document.createElement("option");

      option.value = category;
      option.textContent = category;

      categorySelect.appendChild(option);
    });

    if (categories.includes(currentValue)) {
      categorySelect.value = currentValue;
    }
  }

  // ==========================================
  // 10. FILTER ITEMS
  // ==========================================

  function getVisibleItems() {
    let items = [...(showroomData.items || [])];

    const searchText =
      searchInput?.value.trim().toLowerCase() || "";

    const selectedCategory =
      categorySelect?.value || "all";

    const sortMode =
      sortSelect?.value || "newest";

    if (searchText) {
      items = items.filter(item => {
        const searchableText = [
          item.name,
          item.description,
          item.category,
          item.collection
        ]
          .join(" ")
          .toLowerCase();

        return searchableText.includes(searchText);
      });
    }

    if (selectedCategory !== "all") {
      items = items.filter(
        item => item.category === selectedCategory
      );
    }

    if (activeFilter === "collections") {
      items = items.filter(item => item.collection);
    }

    if (activeFilter === "favorites") {
      items = items.filter(item => item.favorite);
    }

    if (sortMode === "newest") {
      items.sort(
        (a, b) => Number(b.createdAt || 0) -
                  Number(a.createdAt || 0)
      );
    }

    if (sortMode === "oldest") {
      items.sort(
        (a, b) => Number(a.createdAt || 0) -
                  Number(b.createdAt || 0)
      );
    }

    if (sortMode === "az") {
      items.sort((a, b) =>
        (a.name || "").localeCompare(b.name || "")
      );
    }

    if (sortMode === "za") {
      items.sort((a, b) =>
        (b.name || "").localeCompare(a.name || "")
      );
    }

    return items;
  }

  // ==========================================
  // 11. CREATE ITEM CARD
  // ==========================================

  function createItemCard(item) {
    const card = document.createElement("article");
    card.className = "item-card";

    const imageWrap = document.createElement("div");
    imageWrap.className = "item-image-wrap";

    const image = document.createElement("img");
    image.className = "item-image";

    setImage(image, item);

    imageWrap.appendChild(image);

    const content = document.createElement("div");
    content.className = "item-content";

    const category = document.createElement("span");
    category.className = "item-category";
    category.textContent = item.category || "Uncategorized";

    const title = document.createElement("h3");
    title.className = "item-title";
    title.textContent = item.name || "Untitled item";

    const description = document.createElement("p");
    description.className = "item-description";
    description.textContent =
      item.description || "No description available.";

    content.appendChild(category);
    content.appendChild(title);
    content.appendChild(description);

    if (item.collection) {
      const collection = document.createElement("span");
      collection.className = "item-collection";
      collection.textContent = item.collection;

      content.appendChild(collection);
    }

    if (item.favorite) {
      const favorite = document.createElement("span");
      favorite.className = "item-favorite";
      favorite.textContent = "♡ Favorite";

      content.appendChild(favorite);
    }

    card.appendChild(imageWrap);
    card.appendChild(content);

    return card;
  }

  // ==========================================
  // 12. GALLERY
  // ==========================================

  function renderGallery() {
    if (!gallery) return;

    gallery.innerHTML = "";

    const items = getVisibleItems();

    if (emptyState) {
      emptyState.hidden = items.length !== 0;
    }

    items.forEach(item => {
      gallery.appendChild(createItemCard(item));
    });
  }

  // ==========================================
  // 13. TABS
  // ==========================================

  function setupTabs() {
    $$(".tab-button").forEach(button => {
      button.addEventListener("click", () => {
        $$(".tab-button").forEach(tab => {
          tab.classList.remove("active");
        });

        button.classList.add("active");

        activeFilter = button.dataset.filter || "all";

        renderGallery();
      });
    });
  }

  // ==========================================
  // 14. SEARCH AND SORT
  // ==========================================

  function setupFilters() {
    searchInput?.addEventListener("input", renderGallery);

    categorySelect?.addEventListener("change", renderGallery);

    sortSelect?.addEventListener("change", renderGallery);
  }

  // ==========================================
  // 15. THEME
  // ==========================================

  function setupTheme() {
    const savedTheme = localStorage.getItem(THEME_KEY);

    if (savedTheme === "dark") {
      document.body.classList.add("dark-mode");
    }

    themeToggle?.addEventListener("click", () => {
      document.body.classList.toggle("dark-mode");

      const isDark =
        document.body.classList.contains("dark-mode");

      localStorage.setItem(
        THEME_KEY,
        isDark ? "dark" : "light"
      );
    });
  }

  // ==========================================
  // 16. NAVIGATION
  // ==========================================

  function setupNavigation() {
    $$(".nav-link").forEach(link => {
      link.addEventListener("click", () => {
        $$(".nav-link").forEach(item => {
          item.classList.remove("active");
        });

        link.classList.add("active");
      });
    });
  }

  // ==========================================
  // 17. RENDER SHOWROOM
  // ==========================================

  function renderShowroom() {
    renderProfile();
    renderStatistics();
    renderCategories();
    renderGallery();
  }

  // ==========================================
  // 18. INITIALIZE
  // ==========================================

  function init() {
    setupTheme();
    setupTabs();
    setupFilters();
    setupNavigation();

    loadShowroomData();
  }

  init();

})();
