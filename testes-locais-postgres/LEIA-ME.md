# Testes de segurança (só local)

Estes arquivos **não** são para o Supabase. O único SQL para rodar no Supabase é:

o que está em `supabase/migrations/` (na ordem dos nomes).

Aqui ficam os testes de ataque que rodei num Postgres local, imitando o Supabase:

```bash
psql -d banco_de_teste -f 00_stub_supabase_local.sql
psql -d banco_de_teste -f ../supabase/migrations/20261202000000_centro_de_membros.sql
psql -d banco_de_teste -f ../supabase/migrations/20261203000000_fase2_comunidade.sql
psql -d banco_de_teste -f ../supabase/migrations/20261204000000_fase3_leitor_sistema.sql
psql -d banco_de_teste -f ../supabase/migrations/20261205000000_login_google.sql
psql -d banco_de_teste -f ../supabase/migrations/20261206000000_apocalipse_z.sql
psql -d banco_de_teste -f ../supabase/migrations/20261207000000_apocalipse_z_save.sql
psql -d banco_de_teste -f ../supabase/migrations/20261208000000_hub_episodios.sql
psql -d banco_de_teste -f 01_testes_de_ataque.sql   # ou 02, 03, 04_testes_google 05_testes_zumbi ou 06_testes_save.sql ou 07_testes_hub.sql (um por banco novo)
```
