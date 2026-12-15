Usuario escribe texto
        │
        ▼
AI Assistance (application) ── usa ──▶ NaturalLanguageParserPort (interface)
        │                                        │
        │                              implementado por
        │                                        ▼
        │       LlmNaturalLanguageParser (Groq o Gemini, AI_PROVIDER)
        │       o FakeNaturalLanguageParser por defecto (infrastructure)
        │                                        │
        │                          traduce respuesta cruda → ExpenseSuggestion
        │                                        │
        ◀────────────────────────────────────────┘
        │
        ▼
ExpenseSuggestion (Pending) — se muestra al usuario para revisión
        │
        ▼
Usuario confirma/edita
        │
        ▼
ConfirmSuggestionUseCase ── llama a ──▶ CreateFinancialItemUseCase (de Financial Tracking)
                                                  │
                                                  ▼
                                         FinancialItem creado (dominio real)

Para recibos, `ScanReceiptUseCase` lee la imagen con `ReceiptScannerPort`
(`LlmReceiptScanner` si `AI_RECEIPT_PROVIDER` es `groq` o `gemini`; `FakeReceiptScanner`
por defecto), aplica la categoría que la familia confirmó antes para ese comercio
(`MerchantCategoryHistory`) y crea una única `ReceiptSuggestion`. El proveedor de
recibos se configura aparte del de texto (`AI_PROVIDER`).