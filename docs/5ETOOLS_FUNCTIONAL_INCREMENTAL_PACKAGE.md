# 19A.5d — pacote incremental de review materializado

Base 1132982c2fb09fd4d33332bb37514180ddbfd5f4; Quality 46450252194 e audit 46450238172 aprovados, duplicado 46450252325 skipped. Audit 580s. 68 fontes sintéticas (+12), 18906 itens (+642), 16024 referências (+135), 0 validationBlocked, 131 identidades pendentes. Coorte de fechamento: 7 fontes/6 arquivos/413 raízes 2014 e 5 fontes/5 arquivos/452 raízes 2024. 108 consumidores sem fechamento ou cíclicos, 61 acima do orçamento. Fingerprint 5cd204d937a203c31742c964f167d770ae293b2fe2212d4ccb611e5cee57963c.

Novo CLI functional-incremental-package.js:

```
node scripts/5etools/functional-incremental-package.js create OLD_PLAN OLD_REVIEW NEW_PLAN NEW_REVIEW OUT_UPDATE
node scripts/5etools/functional-incremental-package.js apply OLD_PLAN OLD_REVIEW NEW_PLAN UPDATE OUT_REVIEW
```

Planos privados do readback (campo inputPlan, extrair objeto antes de usar CLI). Valida ambos builds na criação, gera contrato com deltaFingerprint, hashes, remoções, reutilização por bytes idênticos, payload de arquivos alterados/novos e manifest alvo exato. Aplicação verifica base, recompõe contrato, rejeita arquivos inesperados e hashes divergentes, escreve diretório novo exclusivo fora do repo/inputs e realiza readback final. Manifesto escrito após packs; limpeza em falha normal. Origem e catálogo ativo intocados. Não reutiliza conteúdo via hard links; cópia privada; nenhuma assinatura ou autenticação, nem fechamento semântico/identidade migrada, nem atualização DB. Reference packs podem mudar só por binding do novo plano, portanto não promete compressão ótima. Teste de reconstrução byte a byte, reutilização, remoção, tamper, exclusividade e limpeza. Suite local não executada. Quality/fast neste commit, sem corpus integral.

Próxima 19A.5e: integrar impacto tipado/raw ao contrato e validar aplicação incremental em ensaio de dois builds; otherSources e demais identidades seguem pendentes. Gate 19A aberto; sem merge main, emulador, DRM ou payload público.

## 19A.5e — impacto vinculado ao pacote incremental

Base 64f21a9cd415376c0ed26ed16b77139294b2064f; Quality 46453664641 e fast audit 46453648423 aprovados, duplicado 46453664631 skipped. Fast 66s, Quality 270s. Último corpus real mantém 18906 itens, 16024 referências e 131 identidades pendentes.

Novos pacotes v2 vinculam impacto tipado (grafo canônico) e, opcionalmente, impacto raw recomputado de ambos snapshots. Fingerprints, bindings e resumos de ambos impactos incorporados ao contrato. Aplicação reconstrói e valida o destino, recalcula o impacto independentemente, rejeita divergências mesmo com contrato resselado e remove diretório incompleto. Pacotes v1 continuam legíveis sem alegação de impacto verificado. CLI aceita quatro argumentos adicionais, depois de OUT_UPDATE ou OUT_REVIEW: OLD_MAIN_DIR OLD_BREW_DIR NEW_MAIN_DIR NEW_BREW_DIR. Abre snapshots pelos commits dos respectivos planos; par obrigatório. Sem snapshots, rawVerification=notEstablished; não confundir com fechamento semântico. Não constitui autenticação de origem ou autorização de runtime. Teste com dois builds sintéticos distintos, raw e typed, reconstrução exata, contrato adulterado, ausência de par de snapshots. Suite local não executada. Quality/fast apenas. Ensaio de dois builds reais permanece pendente e será reservado a marco específico, pois implica duas conversões completas.

Próxima 19A.5f: ensaio incremental real dedicado (sem repetir full audit), verificação do custo e fechamento de lacunas do contrato antes de 19B. Identidades, otherSources e semântica ainda pendentes. Gate 19A aberto.


## 19A.5e.1 — correção da fixture de impacto raw

Quality 46455053936 e fast audit 46455040305 falharam no mesmo teste de integração: changedObservationSources esperado 1, recebido 0. Fixture Main usava mechanics.upstreamSpellRecord (campo de evidência Brew), não mechanics.upstreamSpell, o campo de projeção Main lido por inlineEdges. Corrigida a fixture para espelhar spell-converter.js, mantendo a asserção original e adicionando verificação de uma localização nova e uma inalterada. Sem alteração de produção ou redução de cobertura. Testes locais não executados. Quality/fast apenas; próxima 19A.5f após aprovação.

## 19A.5f — ensaio incremental real dedicado

Base ce1509b95bc96d239e3560b90591dc918776894f. Quality 46456205267 e fast audit 46456190657 aprovados, duplicado 46456205125 skipped. Fast 49s; Quality 163s.

Marker [incremental-rehearsal] ativa fluxo dedicado (sem full audit, sem reprodução dupla da mesma seleção). Os dois builds usam snapshots Main/Brew fixados e escopo A integral idêntico; apenas a coorte de dependência adicionada em 19A.5c é retirada do build-base e mantida no destino. As decisões são sintéticas e descartáveis. Não simula uma mudança de commit upstream, portanto essa cobertura permanece futura. Planos reconstruídos separadamente, dois CLI de conversão reais, create/apply do pacote V2 com os dois pares de snapshots, comparação byte a byte contra build-alvo independente e hashes de todos os arquivos da base. Exige payload e reutilização não vazios, aumento de itens e impacto tipado/raw verificado. Processos filhos separados para limitar heap acumulado. Log apenas contagens, tempos por fase, tamanhos e resumos de impacto; nenhum payload ou arquivo publicado. Diretórios privados temporários removidos no finally. Timeout 45min apenas no marker dedicado; demais pushes 25min. O ensaio substitui o readback/auxiliar/reprodução regular nessa execução, pois o contrato incremental executa readback completo dos dois builds e reconstrução. Testes locais não executados; resultado real e custo ainda dependem do CI.

Próxima 19A.5g: aferir resultados e otimizar custo se necessário, avaliar fechamento de 19A com lacunas de identidade, materialização e readiness explicitamente abertas. Não ativar catálogo ou iniciar cutover. 

## 19A.5g — aferição real e redução de payload por rebind

Base 06e642e4a5b62e05ddf0b97ce565fc94c79b0746. Quality 46458283745 e incremental audit 46458268169 aprovados; duplicado 46458283927 skipped. Audit 1046s (17m26s). Mesmos snapshots upstream; 56→68 fontes sintéticas, 18264→18906 itens, 15889→16024 referências, 0 validationBlocked, 131 identidades pendentes. V2: 381 reutilizados, 585 payload, 0 removidos, 966 packs; 286197487 bytes de pacote, 419324782 bytes de reconstrução (967 arquivos), igualdade byte a byte, base intacta e impacto tipado/raw verificado. Typed: 642 outputs alterados, 378 origens de arestas, 1077 arestas novas, 9652 inalteradas, zero unresolved. Raw: 777 outputs alterados, 330 origens de observações, 1341 localizações novas, 63774 inalteradas, 75 consumidores explícitos/129 arestas no destino. Tempos ms: inputPlans 70522, base 145801, target 145919, create 85014, apply 86026, byteComparison 1035. Target fingerprint 1cac58726db0606f1d6ccbb87b11b9544471927a55889daab1d7bd7ce52bea85.

Pacote incremental v3 (não confundir com contrato de importação canônico V3) adiciona operação rebind de reference packs: reaproveita os registros e metadados de origem byte a byte no conteúdo JSON, altera apenas commits/bindings do envelope com base no plano-alvo e recalcula fingerprint. Só usa rebind quando SHA-256 de bytes serializados coincide exatamente com o alvo validado. Caso contrário, payload completo. Aplicação recompõe as operações a partir da base verificada e plano-alvo, rejeita adulteração mesmo resselada, revalida hashes, readback e impactos. V1/V2 legíveis sem alteração do contrato anterior. Nova métrica rebind separada de reuse. Fixture verifica três packs rebind, um payload por conteúdo alterado, igualdade byte a byte e tentativa de adulteração. Ensaio dedicado atualizado para exigir rebind>0 quando executado novamente; não disparado neste commit. Economia real ainda não medida, testes locais não executados. Quality/fast apenas. Sem alterar identidade, aprovação ou runtime.

Próxima 19A.5h: aferir otimização incremental em marco apropriado; priorizar resolução de identidade e metadados/cobertura pendentes, não declarar gate 19A concluído. Faltam 131 identidades, 1506 fontes aguardando review, 158756 linhas homebrewPending, 901 sourcePending, 4877 sharedSupportPending, otherSources e demais gates. Não avançar formalmente para 19B com catálogo incompleto. Sem merge main/emulador/DRM/payload público.
