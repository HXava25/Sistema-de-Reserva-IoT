import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).first();
async function admin(p: Page) {
  await p.goto("/admin");
  await expect(p).toHaveURL(/admin\/login/);
  await button(p, "Configurar primer acceso demo").click();
  const password = randomUUID();
  await p.getByLabel(/Nueva contraseña/).fill(password);
  await button(p, "Cambiar contraseña inicial").click();
  await p.getByLabel("Contraseña", { exact: true }).fill(password);
  await button(p, "Ingresar").click();
  await expect(p.getByText("Panel de administración")).toBeVisible();
}
async function confirm(p: Page) {
  await button(p, "Continuar").click();
  await expect(p.getByLabel("Hora de inicio")).toBeVisible();
  await button(p, "Continuar").click();
  await p.getByLabel("Motivo o curso").fill("Prueba integral");
  await button(p, "Confirmar solicitud").click();
  await expect(p.getByRole("cell", { name: "Prueba integral" })).toBeVisible();
}
test("guest selection, reserve and cancel on mobile", async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 850 });
  await p.goto("/");
  await button(p, "Siguiente").click();
  await p.locator(".week-slot.free").first().click();
  await button(p, "Entrar como estudiante demo").click();
  await confirm(p);
  await button(p, "Ver detalle").click();
  await button(p, "Cancelar solicitud").click();
  await button(p, "Confirmar").click();
  await expect(p.getByRole("cell", { name: "Cancelada" })).toBeVisible();
});
test("weekly calendar uses five weekday columns and 08:30–18:00 slots", async ({
  page: p,
}) => {
  await p.goto("/calendar");
  await expect(p.locator(".week-day-heading")).toHaveCount(5);
  await expect(p.locator(".week-slot")).toHaveCount(95);
  await expect(p.locator(".week-axis span").first()).toHaveText("08:30");
  await expect(p.locator(".week-axis span").last()).toHaveText("18:00");
  await expect(p.locator(".week-day-heading").filter({ hasText: /sábado|domingo/i })).toHaveCount(0);
});
test("multi-item approval decreases stock and cancellation restores it", async ({
  page: p,
  context,
}) => {
  await p.goto("/components");
  await p.getByLabel("Cantidad").first().fill("2");
  await button(p, "Solicitar préstamo").click();
  await button(p, "Entrar como estudiante demo").click();
  await expect(p.getByLabel(/Arduino/)).toHaveValue("2");
  await p.getByLabel(/Protoboard/).fill("3");
  await confirm(p);
  const a = await context.newPage();
  await admin(a);
  const nav = a.getByRole("navigation", { name: "Administración" });
  await nav.getByText("Préstamos").click();
  await button(a, "Ver detalle").click();
  await button(a, "Aprobar").click();
  await button(a, "Confirmar").click();
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await nav.getByText("Componentes").click();
  await expect(a.getByRole("cell", { name: "6 / 8" })).toBeVisible();
  await expect(a.getByRole("cell", { name: "12 / 15" })).toBeVisible();
  await expect(p.getByRole("cell", { name: "Aprobada" }).first()).toBeVisible();
  await button(p, "Ver detalle").click();
  await button(p, "Cancelar solicitud").click();
  await button(p, "Confirmar").click();
  await expect(a.getByRole("cell", { name: "8 / 8" })).toBeVisible();
});
test("register, reset, login and edit profile without email verification", async ({ page: p }) => {
  await p.goto("/register");
  await p.getByLabel("Nombres y apellidos").fill("Test Account");
  await p.getByLabel("Facultad").selectOption({ index: 1 });
  await p.getByLabel(/Código de estudiante/).fill("20241234b");
  await p.getByLabel("Correo institucional").fill("test@example.org");
  await p.getByLabel(/Contraseña/).fill(randomUUID());
  await button(p, "Crear cuenta").click();
  await button(p, "Recuperar contraseña").click();
  await p.getByLabel("Correo").fill("test@example.org");
  await button(p, "Recuperar contraseña").click();
  await expect(p.getByLabel("Código de recuperación")).toHaveValue(/^\d{6}$/);
  const pass = randomUUID();
  await p.getByLabel(/Nueva contraseña/).fill(pass);
  await button(p, "Restablecer contraseña").click();
  await p.getByLabel(/Código de estudiante/).fill("20241234b");
  await p.getByLabel("Contraseña").fill(pass);
  await button(p, "Ingresar").click();
  await expect(p.locator(".hero")).toBeVisible();
  await button(p, "Mi cuenta").click();
  await p.getByText("Mi perfil").click();
  await p.getByLabel("Nombre completo").fill("Updated Name");
  await button(p, "Guardar").click();
  await expect(p.getByText("Perfil actualizado")).toBeVisible();
  await p.evaluate(() => {
    history.pushState(null, "", "/admin");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(p.getByText(/no tiene acceso/)).toBeVisible();
});

test("a new student can log in immediately after registration", async ({
  page: p,
}) => {
  const code = `${Date.now().toString().slice(-8)}b`;
  const password = randomUUID();
  await p.goto("/register");
  await p.getByLabel("Nombres y apellidos").fill("Immediate Login");
  await p.getByLabel("Facultad").selectOption({ index: 1 });
  await p.getByLabel(/Código de estudiante/).fill(code);
  await p.getByLabel("Correo institucional").fill(`${code}@example.org`);
  await p.getByLabel(/Contraseña/).fill(password);
  await button(p, "Crear cuenta").click();
  await expect(
    p.getByText("Cuenta creada. Ya puedes iniciar sesión."),
  ).toBeVisible();
  await p.getByLabel("Código de estudiante").fill(code);
  await p.getByLabel("Contraseña").fill(password);
  await button(p, "Ingresar").click();
  await expect(p.locator(".hero")).toBeVisible();
});

test("admin delivers, returns and manages inventory", async ({ page: p }) => {
  await admin(p);
  const nav = p.getByRole("navigation", { name: "Administración" });
  await nav.getByText("Préstamos").click();
  for (const name of ["Registrar entrega", "Registrar devolución"]) {
    await button(p, "Ver detalle").click();
    await button(p, name).click();
    await button(p, "Confirmar").click();
    await expect(
      p.getByRole("cell", {
        name: name.includes("entrega") ? "Entregado" : "Devuelto",
      }),
    ).toBeVisible();
  }
  await nav.getByText("Componentes").click();
  await expect(p.getByRole("cell", { name: "12 / 12" })).toBeVisible();
  await button(p, "Nuevo").click();
  for (const [name, value] of Object.entries({
    Código: "CE-10",
    Nombre: "Placa demo",
    Categoría: "Placas",
    "Umbral de stock bajo": "2",
    "Stock inicial": "10",
  }))
    await p.getByLabel(name, { exact: true }).fill(value);
  await button(p, "Guardar").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.getByLabel("Buscar").fill("CE-10");
  await expect(p.getByRole("cell", { name: "Placa demo" })).toBeVisible();
  await button(p, "Poner en mantenimiento").click();
  await expect(button(p, "Activar")).toBeVisible();
  await button(p, "Activar").click();
  await expect(button(p, "Poner en mantenimiento")).toBeVisible();
  await button(p, "Ajustar stock").click();
  await p.getByLabel(/Variación/).fill("-2");
  await p.getByLabel("Motivo").fill("Ajuste demo");
  await button(p, "Guardar").click();
  await expect(p.getByRole("cell", { name: "8 / 8" })).toBeVisible();
  await button(p, "Retirar").click();
  await p.getByLabel("Motivo").fill("Retiro demo");
  await button(p, "Confirmar retiro").click();
  await expect(p.getByText("No hay resultados")).toBeVisible();
  await nav.getByText("Auditoría").click();
  await expect(p.getByRole("cell", { name: "Retiro demo" })).toBeVisible();
});

test("guest can dismiss login and conflicting intervals are rejected", async ({
  page: p,
}) => {
  await p.goto("/laboratories");
  await button(p, "Reservar").click();
  await p.keyboard.press("Escape");
  await expect(p).toHaveURL(/laboratories/);
  await button(p, "Reservar").click();
  await button(p, "Entrar como estudiante demo").click();
  await button(p, "Continuar").click();
  await p.getByLabel("Hora de inicio").selectOption("09:30");
  await p.getByLabel("Hora de fin").selectOption("10:30");
  await button(p, "Continuar").click();
  await expect(p.getByText(/Horario ocupado/)).toBeVisible();
  await p.getByLabel("Hora de fin").selectOption("10:00");
  await button(p, "Continuar").click();
  await expect(p.getByLabel("Motivo o curso")).toBeVisible();
});
test("failed admin login is locked and never reaches the dashboard", async ({
  page: p,
}) => {
  await p.goto("/admin/login");
  await p.getByLabel("Contraseña").fill(randomUUID());
  for (let i = 0; i < 6; i++) {
    await button(p, "Ingresar").click();
    await expect(button(p, "Ingresar")).toBeEnabled();
  }
  await expect(p.getByText(/Acceso bloqueado/)).toBeVisible();
  await expect(p).toHaveURL(/admin\/login/);
});
