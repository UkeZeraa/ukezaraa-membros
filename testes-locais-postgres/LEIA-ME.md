# Testes de segurança (só local)

Estes arquivos **não** são para o Supabase. O único SQL para rodar no Supabase é:

o que está em `supabase/migrations/` (na ordem dos nomes).

Aqui ficam os testes de ataque que rodei num Postgres local, imitando o Supabase:

```bash
psql -d banco_de_teste -f 00_stub_supabase_local.sql
psql -d banco_de_teste -f ../supabase/migrations/20261202000000_centro_de_membros.sql
psql -d banco_de_teste -f ../supabase/migrations/20261203000000_fase2_comunidade.sql
psql -d banco_de_teste -f ../supabase/migrations/20261204000000_fase3_leitor_sistema.sql
psql -d banco_de_teste -f 01_testes_de_ataque.sql   # ou 02_testes_fase2.sql, ou 03_testes_fase3.sql (um por banco novo)
```
