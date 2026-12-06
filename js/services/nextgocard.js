export async function loadDirectory() {
  const response = await fetch("./data/directory.json", {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Não foi possível carregar o diretório: ${response.status}`);
  }

  const directory = await response.json();

  if (!Array.isArray(directory.groups) || !Array.isArray(directory.companies)) {
    throw new Error("Formato de diretório inválido.");
  }

  return directory;
}
