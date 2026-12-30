import { describe, expect, it } from "vitest";
import { bearerMatches, changesPayload, duePayload, isAllowedEndpoint } from "../push-policy";

describe("avisos no celular", () => {
  it("só aceita serviços de push conhecidos", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://web.push.apple.com/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-by3p.notify.windows.com/w/?token=abc",
    ]) expect(isAllowedEndpoint(ok), ok).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com.evil.com/x",
      "https://evilpush.apple.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://localhost/x",
      "https://169.254.169.254/",
      "nada",
    ]) expect(isAllowedEndpoint(bad), bad).toBe(false);
  });
  it("segredo da rotina", () => {
    expect(bearerMatches("Bearer abc", "abc")).toBe(true);
    expect(bearerMatches("Bearer abd", "abc")).toBe(false);
    expect(bearerMatches(null, "abc")).toBe(false);
    // sem segredo configurado, ninguém entra
    expect(bearerMatches("Bearer ", "")).toBe(false);
  });
  it("contas a vencer: sem contas não envia, e resume listas longas", () => {
    expect(duePayload([], [])).toBeNull();
    expect(duePayload(["Energia"], [])).toMatchObject({ title: "1 conta a vencer", body: "Hoje: Energia" });
    expect(duePayload(["A", "B", "C", "D", "E", "F"], ["G"])).toMatchObject({
      title: "7 contas a vencer",
      body: "Hoje: A, B, C, D e mais 2\nAmanhã: G",
    });
  });
  it("inclui os acertos de pessoas, sem valores", () => {
    expect(duePayload([], [], ["Mãe: acerto de janeiro"])).toMatchObject({
      title: "Mês pronto para acertar",
      body: "Mãe: acerto de janeiro",
    });
    expect(duePayload(["Energia"], [], ["Mãe: acerto de janeiro"])).toMatchObject({
      title: "1 conta a vencer",
      body: "Hoje: Energia\nMãe: acerto de janeiro",
    });
  });
  it("junta várias alterações", () => {
    expect(changesPayload("Tati", ["Tati editou Escola"]).body).toBe("Tati editou Escola");
    expect(changesPayload("Tati", ["a", "b", "c"]).body).toBe("Tati fez 3 alterações");
  });
});
