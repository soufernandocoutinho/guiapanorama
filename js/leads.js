export function initLeadForm() {
  const form = document.querySelector("#lead-form");
  const status = document.querySelector("#form-status");

  form.addEventListener("submit", () => {
    status.textContent =
      "Enviando cadastro para a plataforma NextGoCard...";
  });
}
