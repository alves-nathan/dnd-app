# 19A.5y — CLI privado e ensaio real de consulta persistida

Base bf9718c2bdc8b02cfa65283555feb5a358822571. Quality 46697040371 aprovada (269s), fast 46697021081 aprovado (61s), duplicado 46697040265 skipped. Última auditoria de corpus 46693322001, 10m59s: 195459/195459 observados preservados, 189681 selecionados representados/consultáveis, 143108 pendentes indexados, 5778 sem atribuição, zero validationBlocked.

CLI local, sem snapshots upstream para reabrir: depois do readback com argumento 7 (pendingFile), mantenha o JSONL, manifesto de conversão e sidecar privado originais, fora do repositório. Exemplos (paths ilustrativos, PowerShell ou shell; substituir pelos caminhos locais):
```
node scripts/5etools/functional-pending-archive.js verify <pending.jsonl> <manifest.json> <readback.json>
node scripts/5etools/functional-pending-archive.js search <pending.jsonl> <manifest.json> <readback.json> <query.json> <result.json>
node scripts/5etools/functional-pending-archive.js get <pending.jsonl> <manifest.json> <readback.json> <coordinate.json> <record.json>
```
query.json contém objeto com query, filtros opcionais sourceId/kind/status/origin, offset/limit (limite máximo 200); coordinate.json contém somente coordinate obtida da busca. Saída de consulta exclusiva (arquivo novo, fora do repo), stdout somente agregados. Entrada de manifesto/sidecar/query e arquivo de archive deve ser arquivo regular privado externo; sem aprovação ou alteração do catálogo. CLI revalida archive inteiro a cada invocação; API em memória permite várias consultas após uma abertura. Teste sintético cobre verify/search/get, não sobrescrita, parâmetros inválidos, paridade, ausência de conteúdo no agregado.

Ensaio real acionado por [pending-archive-rehearsal] (implica functional corpus audit), sem escrita de conteúdo em Git/artefato CI: JSONL privado em temp exclusivo, valida cobertura de todos os registros e compara busca/get em primeiro, meio e último da ordenação, contabiliza bytes, tempos de materialização/reabertura e maxRSS do processo (KiB em Linux, não pico isolado da fase). Libera referência ao índice de snapshot antes de reabrir, remove arquivo após verificação, finally remove temp. Sem ampliar coortes ou repetir conversão; não roda a etapa de arquivo real em todos os commits. Repetir no marco de fechamento, em execução dedicada caso full audit tenha custo excessivo. Testes locais não executados, resultado real ainda depende do CI.

Próxima 19A.5z: aferir arquivo real e voltar à maior lacuna: aprovação e conversão Homebrew em escala. Separar escopo já autorizado de identidade/edição qualificadas; construir lotes de propostas revisáveis sem autoaprovação real, priorizando volume e fechamento de dependências. 143125 homebrewPending e os demais blockers não são resolvidos pela consulta. Gate 19A aberto. Sem ativação, merge main, emulador, DRM ou payload público.
