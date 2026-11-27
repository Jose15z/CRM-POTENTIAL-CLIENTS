/**
 * Largest business cities per market (approximate centre coordinates).
 * A country-wide Overpass query times out, so country searches are split
 * into one small query per city, largest first.
 */
export type City = { name: string; lat: number; lon: number };

const c = (name: string, lat: number, lon: number): City => ({ name, lat, lon });

export const MAJOR_CITIES: Record<string, City[]> = {
  US: [c("New York", 40.713, -74.006), c("Los Angeles", 34.052, -118.244), c("Chicago", 41.878, -87.63), c("Houston", 29.76, -95.37), c("Miami", 25.762, -80.192), c("Dallas", 32.777, -96.797), c("Atlanta", 33.749, -84.388), c("Phoenix", 33.448, -112.074)],
  CA: [c("Toronto", 43.653, -79.383), c("Montréal", 45.502, -73.567), c("Vancouver", 49.283, -123.121), c("Calgary", 51.045, -114.057), c("Ottawa", 45.421, -75.697), c("Edmonton", 53.546, -113.494)],
  GB: [c("London", 51.507, -0.128), c("Manchester", 53.481, -2.243), c("Birmingham", 52.486, -1.89), c("Leeds", 53.801, -1.549), c("Glasgow", 55.864, -4.252), c("Bristol", 51.455, -2.588), c("Liverpool", 53.408, -2.991)],
  AU: [c("Sydney", -33.869, 151.209), c("Melbourne", -37.814, 144.963), c("Brisbane", -27.47, 153.026), c("Perth", -31.952, 115.861), c("Adelaide", -34.929, 138.601), c("Gold Coast", -28.017, 153.4)],
  DE: [c("Berlin", 52.52, 13.405), c("Hamburg", 53.551, 9.994), c("München", 48.137, 11.576), c("Köln", 50.938, 6.96), c("Frankfurt am Main", 50.111, 8.682), c("Stuttgart", 48.776, 9.183), c("Düsseldorf", 51.227, 6.774), c("Leipzig", 51.34, 12.375)],
  FR: [c("Paris", 48.857, 2.352), c("Lyon", 45.764, 4.836), c("Marseille", 43.297, 5.37), c("Toulouse", 43.605, 1.444), c("Nice", 43.71, 7.262), c("Bordeaux", 44.838, -0.579), c("Lille", 50.629, 3.057)],
  ES: [c("Madrid", 40.417, -3.704), c("Barcelona", 41.385, 2.173), c("Valencia", 39.47, -0.376), c("Sevilla", 37.389, -5.984), c("Málaga", 36.721, -4.421), c("Bilbao", 43.263, -2.935), c("Zaragoza", 41.649, -0.889)],
  NL: [c("Amsterdam", 52.368, 4.904), c("Rotterdam", 51.924, 4.478), c("Den Haag", 52.07, 4.3), c("Utrecht", 52.091, 5.122), c("Eindhoven", 51.441, 5.47), c("Groningen", 53.219, 6.567)],
  AE: [c("Dubai", 25.205, 55.271), c("Abu Dhabi", 24.454, 54.377), c("Sharjah", 25.346, 55.421), c("Ajman", 25.405, 55.513)],
  CH: [c("Zürich", 47.377, 8.542), c("Genève", 46.204, 6.143), c("Basel", 47.56, 7.589), c("Bern", 46.948, 7.447), c("Lausanne", 46.52, 6.633), c("Luzern", 47.05, 8.31)],
  SG: [c("Singapore", 1.29, 103.852), c("Jurong", 1.333, 103.743), c("Tampines", 1.353, 103.945)],
  IE: [c("Dublin", 53.35, -6.26), c("Cork", 51.898, -8.475), c("Galway", 53.271, -9.057), c("Limerick", 52.668, -8.63)],
  NZ: [c("Auckland", -36.849, 174.763), c("Wellington", -41.286, 174.776), c("Christchurch", -43.532, 172.636), c("Hamilton", -37.787, 175.279)],
  PT: [c("Lisboa", 38.722, -9.139), c("Porto", 41.158, -8.629), c("Braga", 41.545, -8.427), c("Coimbra", 40.203, -8.41), c("Faro", 37.019, -7.93)],
  IT: [c("Milano", 45.464, 9.19), c("Roma", 41.903, 12.496), c("Torino", 45.07, 7.687), c("Napoli", 40.852, 14.268), c("Bologna", 44.495, 11.343), c("Firenze", 43.77, 11.256)],
  BE: [c("Bruxelles", 50.85, 4.352), c("Antwerpen", 51.219, 4.402), c("Gent", 51.054, 3.717), c("Liège", 50.633, 5.567), c("Brugge", 51.209, 3.225)],
  AT: [c("Wien", 48.208, 16.373), c("Graz", 47.071, 15.439), c("Linz", 48.306, 14.286), c("Salzburg", 47.809, 13.055), c("Innsbruck", 47.269, 11.404)],
  SE: [c("Stockholm", 59.329, 18.069), c("Göteborg", 57.709, 11.975), c("Malmö", 55.605, 13.004), c("Uppsala", 59.859, 17.639)],
  DK: [c("København", 55.676, 12.568), c("Aarhus", 56.163, 10.204), c("Odense", 55.404, 10.403), c("Aalborg", 57.048, 9.919)],
  NO: [c("Oslo", 59.914, 10.752), c("Bergen", 60.391, 5.322), c("Trondheim", 63.43, 10.395), c("Stavanger", 58.97, 5.733)],
  QA: [c("Doha", 25.286, 51.531), c("Al Rayyan", 25.292, 51.424), c("Al Wakrah", 25.166, 51.598)],
  SA: [c("Riyadh", 24.713, 46.675), c("Jeddah", 21.486, 39.193), c("Dammam", 26.42, 50.089), c("Mecca", 21.389, 39.858), c("Khobar", 26.217, 50.197)],
  MX: [c("Ciudad de México", 19.433, -99.133), c("Guadalajara", 20.659, -103.35), c("Monterrey", 25.686, -100.316), c("Puebla", 19.041, -98.206), c("Querétaro", 20.588, -100.39), c("Cancún", 21.162, -86.851)],
  CL: [c("Santiago", -33.449, -70.669), c("Valparaíso", -33.047, -71.613), c("Concepción", -36.827, -73.05), c("Antofagasta", -23.65, -70.4)],
  PA: [c("Ciudad de Panamá", 8.983, -79.517), c("Colón", 9.359, -79.9), c("David", 8.428, -82.431)],
  PR: [c("San Juan", 18.466, -66.106), c("Bayamón", 18.399, -66.155), c("Ponce", 18.011, -66.614), c("Carolina", 18.381, -65.957)],
  TH: [c("Bangkok", 13.756, 100.502), c("Chiang Mai", 18.788, 98.986), c("Phuket", 7.88, 98.392), c("Pattaya", 12.927, 100.877)],
  CO: [c("Bogotá", 4.711, -74.072), c("Medellín", 6.244, -75.581), c("Cali", 3.452, -76.532), c("Barranquilla", 10.964, -74.796), c("Cartagena", 10.391, -75.479), c("Bucaramanga", 7.119, -73.122)],
};

/** ~13 km × 13 km box around a city centre: small enough for Overpass to answer quickly. */
export function cityBox(city: City, halfLat = 0.12): [number, number, number, number] {
  const halfLon = halfLat / Math.max(Math.cos((city.lat * Math.PI) / 180), 0.3);
  return [city.lat - halfLat, city.lon - halfLon, city.lat + halfLat, city.lon + halfLon];
}
