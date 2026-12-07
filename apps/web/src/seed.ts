import {
  day,
  addDays,
  instant,
  hour,
  uuid,
  type Asset,
  type Kind,
  type Entry,
  type Profile,
  type Log,
} from "./types";
export const faculties =
  "Ingeniería de Sistemas|Administración de Empresas|Agronomía|Antropología|Arquitectura|Ciencias Agrarias|Ciencias Aplicadas|Ciencias de la Comunicación|Ciencias Forestales y del Ambiente|Contabilidad|Derecho y Ciencias Políticas|Economía|Educación|Enfermería|Ingeniería Civil|Ingeniería de Minas|Ingeniería Eléctrica y Electrónica|Ingeniería en Industrias Alimentarias|Ingeniería Mecánica|Ingeniería Metalúrgica y de Materiales|Ingeniería Química|Medicina Humana|Sociología|Trabajo Social|Zootecnia"
    .split("|")
    .map((name, i) => ({ id: "faculty-" + i, name }));
export const policy = {
  pattern: import.meta.env.VITE_CODE_PATTERN || "^[0-9]+[A-Za-z]$",
  domain: import.meta.env.VITE_EMAIL_DOMAIN || "",
  minHours: Number(import.meta.env.VITE_MIN_HOURS || 1),
  maxDays: Number(import.meta.env.VITE_MAX_DAYS || 30),
  maxHours: Number(import.meta.env.VITE_MAX_HOURS || 4),
};
export type Account = Profile & {
  password: string;
  verified: boolean;
  challenge?: string;
  expires?: number;
  generation: number;
};
export function seed() {
  const assets: Asset[] = [];
  function add(
    kind: Kind,
    code: string,
    name: string,
    details: string,
    n: number,
    category = "",
    state: Asset["state"] = "active",
  ) {
    assets.push({
      id: uuid(),
      kind,
      code,
      name,
      details,
      capacity: n,
      category,
      location: "Pabellón FIS · Piso " + ((assets.length % 3) + 1),
      state,
      total: n,
      available: n,
      threshold: 3,
      version: 1,
    });
  }
  [
    "Computación",
    "Redes y Telecomunicaciones",
    "Electrónica",
    "Desarrollo de Software",
    "Robótica",
    "Inteligencia Artificial",
  ].forEach((v, i) =>
    add(
      "laboratories",
      "LAB-0" + (i + 1),
      "Laboratorio de " + v,
      [
        "PCs Core i7, proyector",
        "Switches, routers Cisco",
        "Osciloscopios, fuentes DC",
        "PCs Ryzen, pizarra digital",
        "Brazos robóticos, impresoras 3D",
        "Estaciones GPU",
      ][i],
      [32, 24, 20, 30, 18, 24][i],
      "",
      "active",
    ),
  );
  [
    "Osciloscopio digital",
    "Proyector multimedia",
    "Multímetro",
    "Laptop",
    "Fuente regulable",
    "Impresora 3D",
    "Analizador lógico",
    "Cámara digital",
  ].forEach((v, i) =>
    add(
      "equipment",
      "EQ-0" + (i + 1),
      v,
      [
        "Rigol DS1054Z",
        "Epson X49",
        "Fluke 117",
        "ThinkPad T14",
        "Riden RD6006",
        "Ender 3",
        "Saleae Logic",
        "Canon EOS",
      ][i],
      1,
      [
        "Medición",
        "Audiovisual",
        "Medición",
        "Cómputo",
        "Electrónica",
        "Fabricación",
        "Medición",
        "Audiovisual",
      ][i],
    ),
  );
  [
    "Arduino Uno R3",
    "Sensor ultrasónico",
    "Resistencia 220 Ω",
    "Protoboard",
    "ESP32",
    "Sensor de humedad",
    "Cable Dupont",
    "Diodo LED",
  ].forEach((v, i) =>
    add(
      "components",
      "CE-0" + (i + 1),
      v,
      "",
      [8, 12, 100, 15, 6, 0, 50, 42][i],
      [
        "Placas",
        "Sensores",
        "Pasivos",
        "Conexión",
        "Placas",
        "Sensores",
        "Conexión",
        "Semiconductores",
      ][i],
    ),
  );
  const profile = {
    id: uuid(),
    fullName: "Lucía Rojas",
    facultyId: faculties[0].id,
    studentCode: "20240001b",
    profileVersion: 1,
    email: "estudiante@example.org",
    active: true,
  };
  const entries: Entry[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const d = addDays(day(), offset);
    [[10, 15], [8, 13, 17], [11, 16], [9, 14], [12], [], [10], [14]].forEach(
      (slots, i) =>
        slots.forEach((start) => {
          const a = assets[i];
          entries.push({
            id: uuid(),
            resourceId: a.id,
            userId: profile.id,
            label: a.name,
            applicant: {
              fullName: profile.fullName,
              facultyId: profile.facultyId,
              facultyName: faculties[0].name,
              studentCode: profile.studentCode,
              profileVersion: 1,
            },
            startsAt: instant(d, hour(start)),
            endsAt: instant(d, hour(start + 2)),
            purpose: "Práctica de curso",
            version: 1,
            status: "approved",
          });
        }),
    );
  }
  const student = {
    ...profile,
    id: uuid(),
    fullName: "Mateo Torres",
    studentCode: "20240002b",
    email: "practicas@example.org",
  };
  for (const e of entries) {
    e.userId = student.id;
    e.applicant.fullName = student.fullName;
    e.applicant.studentCode = student.studentCode;
  }
  for (const [i, status] of (["approved", "overdue"] as const).entries()) {
    const a = assets.find((x) => x.code === (i ? "CE-05" : "CE-02"))!;
    a.available--;
    const { fullName, studentCode, facultyId, profileVersion } = profile;
    entries.push({
      id: uuid(),
      userId: profile.id,
      items: [{ componentId: a.id, quantity: 1 }],
      applicant: {
        fullName,
        studentCode,
        facultyId,
        profileVersion,
        facultyName: faculties[0].name,
      },
      label: a.name + " × 1",
      startsAt: instant(addDays(day(), -2), "08:30"),
      endsAt: instant(addDays(day(), i ? -1 : 2), "18:00"),
      purpose: "Proyecto de electrónica",
      status,
      version: 1,
    });
  }
  return {
    assets,
    entries,
    accounts: [
      { ...profile, password: "", verified: true, generation: 1 },
      { ...student, password: "", verified: true, generation: 1 },
    ] as Account[],
    logs: [] as Log[],
    admin: { password: "", generation: 1, failed: 0, until: 0 },
  };
}
export type DB = ReturnType<typeof seed>;
