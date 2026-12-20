export function initSearch({ companies, onResults }) {
  const form = document.querySelector("#directory-search");
  const input = document.querySelector("#search-input");

  function normalize(value) {
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");
  }

  function search({ scrollToResults = false } = {}) {
    const rawQuery = input.value.trim();
    const query = normalize(rawQuery);

    if (!query) {
      onResults(companies, "", scrollToResults);
      return;
    }

    const results = companies.filter((company) => {
      const searchable = normalize(
        [company.name, company.location, company.category].join(" "),
      );

      return searchable.includes(query);
    });

    onResults(results, rawQuery, scrollToResults);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    search({ scrollToResults: true });
  });

  input.addEventListener("input", () => search());
}
