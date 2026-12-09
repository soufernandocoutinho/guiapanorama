export async function loadDirectory() {
  const response = await fetch("./data/directory.json", {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(
      `Não foi possível carregar o diretório: ${response.status}`,
    );
  }

  const directory = await response.json();

  if (
    !Array.isArray(directory.groups) ||
    !Array.isArray(directory.companies) ||
    !directory.localityCoordinates ||
    typeof directory.localityCoordinates !== "object" ||
    Array.isArray(directory.localityCoordinates)
  ) {
    throw new Error("Formato de diretório inválido.");
  }

  for (const [locality, coordinates] of Object.entries(
    directory.localityCoordinates,
  )) {
    if (
      !locality ||
      !Number.isFinite(coordinates?.latitude) ||
      coordinates.latitude < -90 ||
      coordinates.latitude > 90 ||
      !Number.isFinite(coordinates?.longitude) ||
      coordinates.longitude < -180 ||
      coordinates.longitude > 180
    ) {
      throw new Error(`Coordenadas inválidas para a localidade "${locality}".`);
    }
  }

  for (const company of directory.companies) {
    if (
      typeof company.location !== "string" ||
      !Object.prototype.hasOwnProperty.call(
        directory.localityCoordinates,
        company.location,
      )
    ) {
      throw new Error(
        `Não há coordenadas cadastradas para a localidade "${company.location}".`,
      );
    }
  }

  return directory;
}
