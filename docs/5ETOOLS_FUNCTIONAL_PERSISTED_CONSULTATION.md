# 19A.5x — reabertura privada persistida e plano de fechamento

Base 4b920c8db8da6bbaa6865f0f7dea4a2e6b3806c7. Quality 46693335734 aprovada (193s), corpus 46693322001 aprovado (659s, 10m59s; anterior 13m24s), duplicado 46693335753 skipped. Contrato real: 195459/195459 observados com evidência privada, 189681/189681 selecionados com representação/consulta (28682 ocorrências canônicas, 17891 referências, 143108 pendentes consultáveis), 5778 sem atribuição, zero exclusões, zero validationBlocked, 33711 itens. Fingerprint 82cf17f3213dda3b5c437524f97a55b2aec1d389c768e449860e559b88f1d1c5. 121 fontes sinteticamente aprovadas, 131 identityPending, 1453 awaitingReview. Ganho de 145s no tempo global observado, não isolado causalmente.

Implementação: openPendingArchive reabre JSONL materializado em arquivo privado fora do repo, com plano/manifest/reconciliation e resumo esperado originais. Leitura por chunks, offsets em bytes, verificação integral de header, ordem, denominador, metadados, raw fingerprint, identidade e footer/hash esperado. Índice em memória sem cópia persistente adicional de raw; get reabre e verifica tamanho e hash do registro, não precisa de snapshot upstream. Mesma interface search/get de createPendingConsultation, cópias defensivas e paginação; rejeita arquivo incompleto, alterado ou trailing data. Sem afirmar assinatura/autenticidade externa; exige bindings confiáveis locais e materialização anterior. Teste sintético com arquivo temporário, paridade, corrupção, truncamento e footer. Sem alteração de conversores/coortes, Quality + fast structural, sem auditoria de corpus redundante; teste real do arquivo completo reservado ao próximo marco privado. Testes locais não executados.

## Plano de fechamento (não muda gates acordados)

| Trabalho | Evidência necessária | Responsável/fase |
|---|---|---|
| Preservação integral | 195459 ocorrências contabilizadas, contrato verde | 19A, comprovado em auditoria |
| Consulta persistida | arquivo privado reaberto, integridade, cobertura, memória/tempo real | 19A.5x/y, ainda não comprovado no corpus |
| Atribuição e decisão de escopo | 901 + 4877 resolvidos por evidência ou tratamento neutro explícito; sem exclusão tácita | 19A |
| Identidade e aprovação Homebrew | 131 identidades e 1453 fontes aguardando revisão; 121 aprovações apenas sintéticas, não consentimento real | 19A + proprietário, decisões por fonte e lote qualificado, sem aprovação fictícia |
| Conversão integral | 143125 homebrewPending, 2750 auxiliaryDispositionPending, 16082 partialReview, 2425 mechanicalReferencePending; fechar gaps de representação e dependências obrigatórias, sem contar raw como conversão | 19A; semântica de consumidores em 19C/D, não reclassificar pendências para fechar gate |
| Reprodutibilidade | duas gerações byte a byte e full audit no fechamento | 19A |
| Persistência e bootstrap | APIs reais, offline, instalação automática, filtros e legado preservados | 19B |
| Semântica, relações e recuperação | consumidores reais, fechamento de grafo, rollback, regressões e hardening | 19C/D/E/F |
| Cutover/retirada V1/V2 | 20A/B após gates anteriores; testes manuais só após 20B | 20A/B |

Próxima 19A.5y: integrar reabertura ao fluxo CLI privado e exercitar leitura real em ensaio descartável com agregados apenas; depois priorizar aprovação e conversão em lotes qualificados/automatização de evidência, sem assumir que preservação encerra 19A. Gate 19A aberto. Sem ativação, merge main, emulador, DRM ou payload público.
