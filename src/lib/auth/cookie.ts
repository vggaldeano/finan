/**
 * Nome do cookie de sessão. Em produção usa o prefixo "__Host-", que obriga
 * Secure + Path=/ e proíbe Domain (o cookie não vaza para subdomínios).
 */
export const SESSION_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-finan_session" : "finan_session";
