// src/contexts/ai-assistance/infrastructure/providers/llm/llm-request-rejected.error.ts

/**
 * El proveedor rechazó la petición por un problema de configuración o de la propia
 * petición (key inválida, modelo inexistente, parámetros no admitidos). No es un error de
 * dominio: llega al manejador global como 500 y queda en el log.
 */
class LlmRequestRejectedError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
    detail: string,
  ) {
    super(`${provider} rechazó la petición (${status}): ${detail}`);
    this.name = "LlmRequestRejectedError";
  }
}

export { LlmRequestRejectedError };
