import { loadDirectory } from "./services/nextgocard.js";
import { initCountdown } from "./countdown.js";
import { initSearch } from "./search.js";
import { initLeadForm } from "./leads.js";

const grid = document.querySelector("#company-grid");
const groupGrid = document.querySelector("#group-grid");
const groupScrollControls = document.querySelector("#group-scroll-controls");
const groupScrollPrevious = document.querySelector("#group-scroll-prev");
const groupScrollNext = document.querySelector("#group-scroll-next");
const groupResultsControls = document.querySelector("#group-results-controls");
const groupResultsPrevious = document.querySelector("#group-results-prev");
const groupResultsNext = document.querySelector("#group-results-next");
const groupDetail = document.querySelector("#group-detail");
const categoryList = document.querySelector("#category-list");
const categoryScrollControls = document.querySelector(
  "#category-scroll-controls",
);
const categoryScrollPrevious = document.querySelector("#category-scroll-prev");
const categoryScrollNext = document.querySelector("#category-scroll-next");
const emptyState = document.querySelector("#empty-state");
const googleSearchPanel = document.querySelector("#google-search-panel");
const googleQueryInput = document.querySelector("#google-query");
const resultsTitle = document.querySelector("#results-title");
const resultsCount = document.querySelector("#results-count");
const companyCount = document.querySelector("#company-count");
const taxonomyTitle = document.querySelector("#taxonomy-title");
const backToGroups = document.querySelector("#back-to-groups");
const locationDialog = document.querySelector("#location-dialog");
const locationStatus = document.querySelector("#location-status");
const locationMessage = document.querySelector("#location-message");
const locationPromptMessage = document.querySelector(
  "#location-prompt-message",
);
const enableLocationButton = document.querySelector("#enable-location");
const skipLocationButton = document.querySelector("#skip-location");
const retryLocationButton = document.querySelector("#retry-location");
const companyClickStorageKey = "guia-panorama:company-clicks:v1";
const locationChoiceStorageKey = "guia-panorama:location-choice:v1";
const membershipCategory = "Seja Membro";
const brandLogo = document.querySelector(".brand-logo");
const localityRadiusKm = 80;

let directory = { groups: [], companies: [] };
let selectedGroup = null;
let initialRecommendationView = null;
let initialLocationRequestStarted = false;
let isInitialRecommendationView = true;

if (brandLogo.complete && brandLogo.naturalWidth === 0) {
  brandLogo.hidden = true;
} else {
  brandLogo.addEventListener(
    "error",
    () => {
      brandLogo.hidden = true;
    },
    { once: true },
  );
}

function toggleGoogleSearch(visible, query = "") {
  googleSearchPanel.hidden = !visible;
  googleQueryInput.value = visible ? query : "";
}

function safeDestination(url) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function readCompanyClickCounts() {
  try {
    const savedCounts = window.localStorage.getItem(companyClickStorageKey);
    if (!savedCounts) return {};

    const counts = JSON.parse(savedCounts);
    if (!counts || typeof counts !== "object" || Array.isArray(counts)) {
      throw new TypeError(
        "O histórico de acessos às empresas tem um formato inválido.",
      );
    }

    return counts;
  } catch (error) {
    console.error(
      "Não foi possível ler o histórico de acessos às empresas.",
      error,
    );
    return {};
  }
}

function readLocationChoice() {
  try {
    const choice = window.localStorage.getItem(locationChoiceStorageKey);
    return choice === "allowed" || choice === "declined" ? choice : null;
  } catch (error) {
    console.error("Não foi possível ler a preferência de localização.", error);
    return null;
  }
}

function saveLocationChoice(choice) {
  try {
    window.localStorage.setItem(locationChoiceStorageKey, choice);
  } catch (error) {
    console.error(
      "Não foi possível salvar a preferência de localização.",
      error,
    );
  }
}

function recordCompanyClick(url) {
  try {
    const counts = readCompanyClickCounts();
    const currentCount =
      Number.isSafeInteger(counts[url]) && counts[url] > 0 ? counts[url] : 0;
    counts[url] = Math.min(currentCount + 1, Number.MAX_SAFE_INTEGER);
    window.localStorage.setItem(companyClickStorageKey, JSON.stringify(counts));
  } catch (error) {
    console.error("Não foi possível registrar o acesso à empresa.", error);
  }
}

function getMostAccessedCompanies(companies) {
  const counts = readCompanyClickCounts();

  return companies
    .map((company, index) => ({
      company,
      index,
      count:
        Number.isSafeInteger(counts[company.url]) && counts[company.url] > 0
          ? counts[company.url]
          : 0,
    }))
    .filter(({ count }) => count > 0)
    .sort(
      (first, second) =>
        second.count - first.count || first.index - second.index,
    )
    .slice(0, 3)
    .map(({ company }) => company);
}

function getVisitorPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Este navegador não oferece acesso à localização."));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      maximumAge: 300000,
      timeout: 12000,
    });
  });
}

async function getLocationPermissionState() {
  if (!navigator.permissions?.query) return "unknown";

  try {
    const permission = await navigator.permissions.query({
      name: "geolocation",
    });
    return permission.state;
  } catch (error) {
    console.warn(
      "Não foi possível consultar a permissão de localização.",
      error,
    );
    return "unknown";
  }
}

function distanceInKilometers(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(second.latitude - first.latitude);
  const longitudeDifference = radians(second.longitude - first.longitude);
  const firstLatitude = radians(first.latitude);
  const secondLatitude = radians(second.latitude);
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDifference / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function getNearbyCompanies(position) {
  const visitor = {
    latitude: Math.round(position.coords.latitude * 10) / 10,
    longitude: Math.round(position.coords.longitude * 10) / 10,
  };

  return directory.companies
    .map((company, index) => {
      const coordinates = directory.localityCoordinates[company.location];
      return coordinates
        ? {
            company,
            index,
            distance: distanceInKilometers(visitor, coordinates),
          }
        : null;
    })
    .filter((entry) => entry && entry.distance <= localityRadiusKm)
    .sort(
      (first, second) =>
        first.distance - second.distance || first.index - second.index,
    )
    .map(({ company }) => company);
}

function getFallbackProducts() {
  const products = directory.groups.flatMap(
    (group) => group.directProducts || [],
  );
  const nextGoHealthProducts = products.filter(
    (product) => product.supplier === "NextGo Saúde",
  );
  const discountClub = products.find(
    (product) =>
      product.supplier === "Clube de Descontos" &&
      product.name === "Clube de Descontos",
  );

  if (nextGoHealthProducts.length < 2 || !discountClub) {
    throw new Error("Não foi possível carregar as ofertas de recomendação.");
  }

  return [...nextGoHealthProducts.slice(0, 2), discountClub];
}

function renderRecommendationView(
  view,
  { scrollToRecommendation = false } = {},
) {
  resultsTitle.textContent = view.title;
  setLocationNotice(view.status, { showRetry: view.canRetry });
  renderDirectoryCards(view.companies, view.products);
  toggleGoogleSearch(view.showGoogleSearch);

  if (scrollToRecommendation) {
    const target = view.companies.length
      ? document.querySelector("#categorias")
      : googleSearchPanel;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function setLocationNotice(message, { showRetry = false } = {}) {
  locationMessage.textContent = message;
  locationStatus.hidden = !message;
  retryLocationButton.hidden = !showRetry;
}

function showFallbackRecommendations(status, canRetry = false) {
  return {
    title: "Conheça nossos Planos de Telemedicina",
    status,
    companies: [],
    products: getFallbackProducts(),
    canRetry,
    showGoogleSearch: true,
  };
}

function showLocationPrompt(message) {
  resultsTitle.textContent = "Empresas próximas de você";
  setLocationNotice("");
  locationPromptMessage.textContent = message;
  grid.replaceChildren();
  emptyState.hidden = true;
  resultsCount.textContent = "";
  if (!locationDialog.open) locationDialog.showModal();
}

function closeLocationPrompt() {
  if (locationDialog.open) locationDialog.close();
}

function declineLocationPrompt() {
  closeLocationPrompt();
  isInitialRecommendationView = true;
  saveLocationChoice("declined");
  initialRecommendationView = showFallbackRecommendations(
    "A localização não foi compartilhada ou não pôde ser determinada. Conheça nossos Planos de Telemedicina.",
    true,
  );
  renderRecommendationView(initialRecommendationView, {
    scrollToRecommendation: true,
  });
}

function requestInitialLocation() {
  if (initialLocationRequestStarted) return;

  closeLocationPrompt();
  isInitialRecommendationView = true;
  initialLocationRequestStarted = true;
  resultsTitle.textContent = "Encontrando empresas próximas...";
  setLocationNotice("Solicitando permissão de localização ao navegador.");

  getVisitorPosition()
    .then(
      (position) => {
        const companies = getNearbyCompanies(position);
        initialRecommendationView = companies.length
          ? {
              title: "Empresas próximas de você",
              status:
                "Exibindo empresas cadastradas em localidades próximas à sua.",
              companies,
              products: [],
            }
          : showFallbackRecommendations(
              "Não encontramos empresas cadastradas proximas a voce. Conheça nossos Planos de Telemedicina.",
              true,
            );
        saveLocationChoice("allowed");
      },
      (error) => {
        if (error.code === 1) saveLocationChoice("declined");
        initialRecommendationView = showFallbackRecommendations(
          "A localização não foi compartilhada ou não pôde ser determinada. Conheça nossos Planos de Telemedicina.",
          true,
        );
      },
    )
    .then(() => {
      initialLocationRequestStarted = false;
      if (isInitialRecommendationView) {
        renderRecommendationView(initialRecommendationView, {
          scrollToRecommendation: true,
        });
      }
    })
    .catch((error) => {
      initialLocationRequestStarted = false;
      console.error(
        "Não foi possível exibir as recomendações iniciais.",
        error,
      );
      initialRecommendationView = showFallbackRecommendations(
        "A localização não foi compartilhada ou não pôde ser determinada. Conheça nossos Planos de Telemedicina.",
        true,
      );
      if (isInitialRecommendationView) {
        renderRecommendationView(initialRecommendationView, {
          scrollToRecommendation: true,
        });
      }
    });
}

async function showInitialRecommendations() {
  isInitialRecommendationView = true;

  const mostAccessed = getMostAccessedCompanies(directory.companies);
  if (mostAccessed.length) {
    renderRecommendationView({
      title: "Mais acessadas neste navegador",
      status: "",
      companies: mostAccessed,
      products: [],
    });
    return;
  }

  if (initialRecommendationView) {
    renderRecommendationView(initialRecommendationView);
    return;
  }

  const choice = readLocationChoice();
  if (choice === "declined") {
    initialRecommendationView = showFallbackRecommendations(
      "A localização não foi compartilhada ou não pôde ser determinada. Conheça nossos Planos de Telemedicina.",
      true,
    );
    renderRecommendationView(initialRecommendationView, {
      scrollToRecommendation: true,
    });
    return;
  }

  if (initialLocationRequestStarted) return;

  const permissionState = await getLocationPermissionState();
  if (!isInitialRecommendationView || readLocationChoice() === "declined") {
    return;
  }

  if (permissionState === "granted") {
    saveLocationChoice("allowed");
    requestInitialLocation();
    return;
  }

  if (permissionState === "denied") {
    saveLocationChoice("declined");
    initialRecommendationView = showFallbackRecommendations(
      "A localização não foi compartilhada ou não pôde ser determinada. Conheça nossos Planos de Telemedicina.",
      true,
    );
    renderRecommendationView(initialRecommendationView, {
      scrollToRecommendation: true,
    });
    return;
  }

  showLocationPrompt(
    choice === "allowed"
      ? "Para atualizar as empresas próximas, ative novamente a localização. Ao tocar em “Ativar localização”, o navegador pedirá permissão. Usaremos uma posição aproximada no aparelho; as coordenadas não serão armazenadas nem enviadas pelo site."
      : "Ative a localização para ver empresas cadastradas próximas de você. Ao tocar em “Ativar localização”, o navegador pedirá permissão. Usaremos uma posição aproximada no aparelho; as coordenadas não serão armazenadas nem enviadas pelo site.",
  );
}

function updateGroupScrollControls() {
  const controlPairs = [
    [groupScrollPrevious, groupScrollNext],
    [groupResultsPrevious, groupResultsNext],
  ];

  if (selectedGroup) {
    const canChangeGroup = directory.groups.length > 1;
    groupResultsControls.hidden = false;
    controlPairs.forEach(([previous, next]) => {
      previous.setAttribute("aria-label", "Grupo anterior");
      next.setAttribute("aria-label", "Próximo grupo");
      previous.disabled = !canChangeGroup;
      next.disabled = !canChangeGroup;
    });
    return;
  }

  groupResultsControls.hidden = true;
  groupScrollPrevious.setAttribute("aria-label", "Grupos anteriores");
  groupScrollNext.setAttribute("aria-label", "Próximos grupos");
  const maxScroll = groupGrid.scrollWidth - groupGrid.clientWidth;
  const hasOverflow = maxScroll > 1;
  groupScrollPrevious.disabled = !hasOverflow || groupGrid.scrollLeft <= 1;
  groupScrollNext.disabled =
    !hasOverflow || groupGrid.scrollLeft >= maxScroll - 1;
  groupResultsPrevious.disabled = groupScrollPrevious.disabled;
  groupResultsNext.disabled = groupScrollNext.disabled;
}

function scrollGroups(direction) {
  groupGrid.scrollBy({
    left: direction * groupGrid.clientWidth,
    behavior: "smooth",
  });
}

function updateCategoryScrollControls() {
  const hasMultipleCategories = categoryList.children.length > 1;
  categoryScrollControls.hidden = !hasMultipleCategories;

  const maxScroll = categoryList.scrollWidth - categoryList.clientWidth;
  const hasOverflow = hasMultipleCategories && maxScroll > 1;
  categoryScrollPrevious.disabled =
    !hasOverflow || categoryList.scrollLeft <= 1;
  categoryScrollNext.disabled =
    !hasOverflow || categoryList.scrollLeft >= maxScroll - 1;
}

function scrollCategories(direction) {
  categoryList.scrollBy({
    left: direction * categoryList.clientWidth,
    behavior: "smooth",
  });
}

function navigateGroups(direction) {
  if (!selectedGroup) {
    scrollGroups(direction);
    return;
  }

  const currentIndex = directory.groups.indexOf(selectedGroup);
  if (currentIndex === -1 || directory.groups.length < 2) return;

  const nextIndex =
    (currentIndex + direction + directory.groups.length) %
    directory.groups.length;
  selectGroup(directory.groups[nextIndex]);
}

function createImageSlot({ src, alt, label, className }) {
  const slot = document.createElement("div");
  slot.className = `image-slot ${className}`;

  const fallback = document.createElement("span");
  fallback.className = "image-slot-label";
  fallback.textContent = label;
  fallback.hidden = Boolean(src);

  if (src) {
    const image = document.createElement("img");
    image.src = src;
    image.alt = alt;
    image.loading = "lazy";
    image.addEventListener(
      "error",
      () => {
        image.hidden = true;
        fallback.hidden = false;
        slot.classList.add("image-slot-placeholder");
      },
      { once: true },
    );
    slot.append(image);
  } else {
    slot.classList.add("image-slot-placeholder");
  }

  slot.append(fallback);
  return slot;
}

function companyHasPlacement(company, group, category = null) {
  const placements = [
    { group: company.group, category: company.category },
    ...(company.additionalPlacements || []),
  ];

  return placements.some(
    (placement) =>
      placement.group === group &&
      (!category || placement.category === category),
  );
}

function getMembershipProducts() {
  const membershipGroup = directory.groups.find((group) =>
    group.categories.includes(membershipCategory),
  );
  const products =
    membershipGroup?.directProducts?.filter(
      (product) => product.category === membershipCategory,
    ) || [];

  if (!products.length) {
    throw new Error(
      "Não foi encontrada uma oferta cadastrada para Seja Membro.",
    );
  }

  return products;
}

function createCompanyCard(company, categoryName = company.category) {
  const card = document.createElement("article");
  card.className = "company-card";

  const media = createImageSlot({
    src: company.image,
    alt: `Logo de ${company.name}`,
    label: company.name,
    className: "company-card-media",
  });

  const body = document.createElement("div");
  body.className = "company-card-body";

  const category = document.createElement("span");
  category.className = "company-card-category";
  category.textContent = categoryName;

  const name = document.createElement("h3");
  name.textContent = company.name;

  const location = document.createElement("p");
  location.className = "company-card-location";
  location.textContent = company.location;

  const link = document.createElement("a");
  link.className = "company-card-link";
  link.textContent = "Acessar página";
  link.setAttribute("aria-label", `Acessar a página de ${company.name}`);

  if (safeDestination(company.url)) {
    link.href = company.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", () => recordCompanyClick(company.url));
  } else {
    link.hidden = true;
  }

  body.append(category, name, location);
  if (!link.hidden) body.append(link);
  card.append(media, body);
  return card;
}

function createDirectProductCard(product) {
  const card = document.createElement("article");
  card.className = "company-card";

  const media = createImageSlot({
    src: product.image,
    alt: `${product.supplier || product.name} - ${product.name}`,
    label: product.supplier || product.name,
    className: "company-card-media",
  });

  const content = document.createElement("div");
  content.className = "company-card-body";

  const category = document.createElement("span");
  category.className = "company-card-category";
  category.textContent = product.category || "Oferta";

  const title = document.createElement("h3");
  title.textContent = product.name;

  const supplier = document.createElement("p");
  supplier.className = "company-card-location";
  supplier.textContent = product.supplier
    ? `Fornecedor: ${product.supplier}`
    : "";

  const description = document.createElement("p");
  description.className = "company-card-description";
  description.textContent = product.description;
  content.append(category, title, supplier, description);

  const link = document.createElement("a");
  link.className = "company-card-link";
  link.textContent = product.button;
  link.setAttribute("aria-label", `${product.button}: ${product.name}`);
  if (safeDestination(product.url)) {
    link.href = product.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    content.append(link);
  }

  card.append(media, content);
  return card;
}

function renderDirectoryCards(companies, products = [], categoryName = null) {
  grid.replaceChildren();
  const total = companies.length + products.length;

  emptyState.hidden = total > 0;
  companies.forEach((company) => {
    grid.append(createCompanyCard(company, categoryName || company.category));
  });
  products.forEach((product) => {
    grid.append(createDirectProductCard(product));
  });

  resultsCount.textContent = products.length
    ? `${total} ${total === 1 ? "resultado encontrado" : "resultados encontrados"}`
    : total === 1
      ? "1 empresa encontrada"
      : `${total} empresas encontradas`;
}

function renderGroups() {
  groupGrid.replaceChildren();

  directory.groups.forEach((group) => {
    const count = directory.companies.filter((company) =>
      companyHasPlacement(company, group.name),
    ).length;
    const productCount = (group.directProducts || []).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "group-card";
    button.dataset.group = group.name;

    const countLabel = count
      ? `${count} ${count === 1 ? "anunciante" : "anunciantes"}`
      : group.categories.length
        ? `${group.categories.length} ${group.categories.length === 1 ? "categoria" : "categorias"}`
        : productCount
          ? `${productCount} ${productCount === 1 ? "oferta" : "ofertas"}`
          : "Conheça as opções";
    button.setAttribute("aria-label", `${group.name}: ${countLabel}`);

    const image = createImageSlot({
      src: group.image,
      alt: "",
      label: "",
      className: "group-card-media",
    });

    button.append(image);
    groupGrid.append(button);
  });

  updateGroupScrollControls();
}

function selectGroup(group) {
  isInitialRecommendationView = false;
  locationStatus.hidden = true;
  selectedGroup = group;
  taxonomyTitle.textContent = group.name;
  groupGrid.hidden = true;
  groupDetail.hidden = false;
  backToGroups.hidden = false;
  updateGroupScrollControls();
  categoryList.replaceChildren();
  categoryList.scrollLeft = 0;

  const categories = group.categories.length
    ? group.categories
    : [membershipCategory];

  categories.forEach((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "category-button";
    button.dataset.category = category;
    button.setAttribute("aria-label", category);

    const image = createImageSlot({
      src:
        group.categoryImages?.[category] ||
        directory.groups.find((item) => item.categoryImages?.[category])
          ?.categoryImages?.[category],
      alt: "",
      label: "",
      className: "category-button-media",
    });

    button.append(image);
    categoryList.append(button);
  });

  updateCategoryScrollControls();
  setCategory(null);
}

function setCategory(category) {
  isInitialRecommendationView = false;
  locationStatus.hidden = true;
  toggleGoogleSearch(false);
  document.querySelectorAll(".category-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.category === category);
  });

  if (!category) {
    resultsTitle.textContent = selectedGroup
      ? `Anunciantes e ofertas de ${selectedGroup.name}`
      : "Empresas cadastradas";
    const companies = selectedGroup
      ? directory.companies.filter((company) =>
          companyHasPlacement(company, selectedGroup.name),
        )
      : directory.companies;
    renderDirectoryCards(companies, selectedGroup?.directProducts || []);
    return;
  }

  resultsTitle.textContent = category;
  const companies = directory.companies.filter((company) =>
    companyHasPlacement(company, selectedGroup?.name, category),
  );
  const products =
    selectedGroup?.categories.length === 0 && category === membershipCategory
      ? getMembershipProducts()
      : (selectedGroup?.directProducts || []).filter(
          (product) => product.category === category,
        );
  renderDirectoryCards(companies, products, category);
  document.querySelector("#empresas").scrollIntoView({ behavior: "smooth" });
}

async function start() {
  try {
    directory = await loadDirectory();
  } catch (error) {
    console.error(error);
  }

  companyCount.textContent = String(directory.companies.length);
  renderGroups();

  groupGrid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-group]");
    if (!button) return;
    const group = directory.groups.find(
      (item) => item.name === button.dataset.group,
    );
    if (group) selectGroup(group);
  });

  groupScrollPrevious.addEventListener("click", () => navigateGroups(-1));
  groupScrollNext.addEventListener("click", () => navigateGroups(1));
  groupResultsPrevious.addEventListener("click", () => navigateGroups(-1));
  groupResultsNext.addEventListener("click", () => navigateGroups(1));
  groupGrid.addEventListener("scroll", updateGroupScrollControls, {
    passive: true,
  });
  categoryList.addEventListener("scroll", updateCategoryScrollControls, {
    passive: true,
  });
  window.addEventListener("resize", updateGroupScrollControls);
  window.addEventListener("resize", updateCategoryScrollControls);

  categoryList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    setCategory(button.dataset.category);
  });

  categoryScrollPrevious.addEventListener("click", () => scrollCategories(-1));
  categoryScrollNext.addEventListener("click", () => scrollCategories(1));
  enableLocationButton.addEventListener("click", requestInitialLocation);
  retryLocationButton.addEventListener("click", requestInitialLocation);
  skipLocationButton.addEventListener("click", declineLocationPrompt);
  locationDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    declineLocationPrompt();
  });

  backToGroups.addEventListener("click", () => {
    selectedGroup = null;
    taxonomyTitle.textContent = "Grupos de negócios";
    groupGrid.hidden = false;
    groupScrollControls.hidden = false;
    groupDetail.hidden = true;
    backToGroups.hidden = true;
    updateGroupScrollControls();
    toggleGoogleSearch(false);
    showInitialRecommendations();
  });

  initSearch({
    companies: directory.companies,
    onResults(companies, query, scrollToResults) {
      isInitialRecommendationView = false;
      locationStatus.hidden = true;
      selectedGroup = null;
      taxonomyTitle.textContent = "Grupos de negócios";
      groupGrid.hidden = false;
      groupScrollControls.hidden = false;
      groupDetail.hidden = true;
      backToGroups.hidden = true;
      resultsTitle.textContent = query
        ? `Resultados para "${query}"`
        : "Empresas cadastradas";
      renderDirectoryCards(companies);
      toggleGoogleSearch(Boolean(query && companies.length === 0), query);
      renderGroups();

      if (query && scrollToResults) {
        const target = companies.length
          ? document.querySelector("#empresas")
          : googleSearchPanel;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
  });

  initCountdown({
    finishAt: "2027-01-01T02:59:00-03:00",
  });

  initLeadForm();
  document.querySelector("#current-year").textContent = String(
    new Date().getFullYear(),
  );
  showInitialRecommendations();
}

start();
