import { beforeAll, describe, expect, it, vi } from "vitest";

describe("limites do pool", () => {
  let withPoolLimits: (url: string) => string;
  beforeAll(async () => {
    // endereço fictício: criar o cliente não abre conexão
    vi.stubEnv("DATABASE_URL", "mysql://u:s@localhost:3306/b");
    ({ withPoolLimits } = await import("../db"));
  });
  it("não mantém conexões ociosas e preserva a senha codificada", () => {
    expect(withPoolLimits("mysql://u:a%40b@localhost:3306/b")).toBe(
      "mysql://u:a%40b@localhost:3306/b?connectionLimit=3&minimumIdle=0",
    );
  });
  it("respeita valores definidos na própria URL", () => {
    expect(withPoolLimits("mysql://u:s@h/b?connectionLimit=5")).toContain("connectionLimit=5&minimumIdle=0");
  });
});
