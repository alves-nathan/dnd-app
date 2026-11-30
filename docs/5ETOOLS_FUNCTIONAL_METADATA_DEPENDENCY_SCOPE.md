# 19A.5b — escopo de includes e dependência física

Base dbe2b41a36ddd5c06f374ece888486d71f6b4a9e. Quality 46445481402 e audit 46445465352 aprovados, duplicado 46445481610 skipped. Audit 603s (10m03s). 56 fontes sintéticas (+9), 18264 itens (+285), 15889 referências, 0 validationBlocked, 131 identidades pendentes. Coorte multi-source: 3 arquivos/6 fontes/244 raízes 2014 e 1 arquivo/3 fontes/192 raízes 2024. Fingerprint 9d2898d2df8280ff125866fec3c70e4e1d1570c8693ff3a9ddbc08c3a9a36ac4.

buildDependencyScope trata includes como candidato de escopo de coleção, não como cópia ou merge de conteúdo. Exige cobertura integral por kind/source, todos os roots selecionados, identidade única, código exato, destino aprovado, ausência de colisão e grafo acíclico. Distingue mainIncludeScope/homebrewIncludeScope; permite referência explícita ao endpoint já emitido em mesma edição para links Brew cross-file, sem liberar _copy (copy preflight ainda exige field dependencies) ou inventar IDs. Conversor preserva homebrewDependencyMaterializationPending, sem execução automática. otherSources mantém findWith no edge privado e permanece bloqueado até semântica de publicação/alias. Dependência de fonte física recuperada sem índice pode apontar para caminho único aprovado com declaração exata e blob vinculados. Amplia registro de colisões com fontes observadas mesmo sem identidade resolver. Testes de cobertura incompleta, edição, otherSources, destino físico e falha fechada. Suite local não executada.

Nesta entrega Quality/fast apenas. Próxima 19A.5c: coorte de dependências/includes com fechamento explícito e aferição conjunta; otherSources requer semântica própria. Pacote incremental permanece próximo objetivo, não implementado neste commit. Gate 19A aberto, sem merge main/emulador/DRM/payload público.


## 19A.5b.1 — correção de tipagem de fixture

Quality 46447987500 falhou no typecheck (TS2353: identityBasis não previsto no tipo inferido; TS2345: metaIssues inferido como never[]). Fast audit 46447966561 aprovado; duplicado 46447987855 skipped. Corrigida somente a tipagem da fixture: identityBasis opcional no binding e metaIssues string[]. Sem alteração de produção, assertions ou relaxamento de validação. Testes locais não executados; repetir Quality/fast, sem ensaio integral por alteração exclusivamente de teste. Próxima 19A.5c após aprovação.
