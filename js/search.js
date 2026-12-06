export function initSearch({ companies, onResults }) {
  const form = document.querySelector("#directory-search");
  const input = document.querySelector("#search-input");

  function search() {
    const query = input.value.trim().toLocaleLowerCase("pt-BR");

    if (!query) {
      onResults(companies, "");
      return;
    }

    const results = companies.filter((company) => {
      const searchable = [
        company.name,
        company.location,
        company.category,
      ]
        .join(" ")
        .toLocaleLowerCase("pt-BR");

      return searchable.includes(query);
    });

    onResults(results, input.value.trim());
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    search();
  });

  input.addEventListener("input", () => {
    if (!input.value.trim()) search();
  });
}
