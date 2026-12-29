-- Las sesiones abiertas pasan a guardarse como huella SHA-256, sin cerrarse.
UPDATE "refresh_tokens" SET "value" = encode(sha256(convert_to("value", 'UTF8')), 'hex');
