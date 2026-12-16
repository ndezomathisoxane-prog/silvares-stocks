-- =============================================================================
-- SUPABASE / POSTGRESQL — SCHÉMA DE SYNCHRONISATION HORS LIGNE & CONFLITS
-- Colonnes updated_at / deleted_at, trigger automatique, table alertes_sync,
-- index de pagination incrémentale et RPC idempotente enregistrer_vente.
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Trigger automatique de mise à jour de updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Tables maîtres et transactionnelles (création ou évolution sécurisée)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  boutique_id text not null,
  nom text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.produits (
  id uuid primary key default gen_random_uuid(),
  boutique_id text not null,
  reference text,
  sku text not null,
  code_barre text,
  nom text not null,
  categorie text not null,
  unite text not null default 'pièce',
  prix_achat numeric(14, 2) not null default 0,
  prix_vente numeric(14, 2) not null default 0,
  tva numeric(5, 2) not null default 0,
  seuil_alerte integer not null default 0,
  stock integer not null default 0,
  fournisseur text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.prix (
  id text primary key,
  produit_id uuid not null references public.produits(id) on delete cascade,
  boutique_id text not null,
  prix_achat numeric(14, 2) not null default 0,
  prix_vente numeric(14, 2) not null default 0,
  tva numeric(5, 2) not null default 0,
  devise text not null default 'XAF',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.stocks (
  produit_id uuid not null references public.produits(id) on delete cascade,
  boutique_id text not null,
  quantite numeric(14, 3) not null default 0,
  seuil_alerte integer not null default 0,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  primary key (produit_id, boutique_id)
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  boutique_id text not null,
  nom text not null,
  telephone text not null default '',
  email text,
  encours_credit numeric(14, 2) not null default 0,
  plafond_credit numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.ventes (
  id uuid primary key, -- Généré côté client (UUID v4)
  boutique_id text not null,
  ticket_number text not null,
  vendeur_id text not null,
  vendeur_nom text not null,
  client_id uuid null references public.clients(id),
  sous_total numeric(14, 2) not null default 0,
  remise numeric(14, 2) not null default 0,
  tva numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  montant_paye numeric(14, 2) not null default 0,
  monnaie_rendue numeric(14, 2) not null default 0,
  statut text not null default 'COMPLETED',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.lignes_vente (
  id uuid primary key default gen_random_uuid(),
  vente_id uuid not null references public.ventes(id) on delete cascade,
  produit_id uuid not null,
  produit_nom text not null,
  sku text not null default '',
  prix_unitaire numeric(14, 2) not null,
  prix_achat numeric(14, 2) not null default 0,
  quantite numeric(14, 3) not null,
  remise_pourcent numeric(5, 2) not null default 0,
  total numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

-- 3. Table alertes_sync (écarts de stock, écarts de prix, erreurs de validation)
create table if not exists public.alertes_sync (
  id uuid primary key default gen_random_uuid(),
  boutique_id text not null,
  type text not null check (type in ('ECART_STOCK', 'ECART_PRIX', 'ERREUR_VALIDATION')),
  produit_id uuid null,
  produit_nom text null,
  vente_id uuid null,
  vente_ticket text null,
  message text not null,
  statut text not null default 'NOUVELLE' check (statut in ('NOUVELLE', 'RESOLUE', 'IGNOREE')),
  date timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

-- 4. Ajout défensif des colonnes updated_at / deleted_at si les tables existaient déjà
alter table public.categories   add column if not exists updated_at timestamptz not null default now();
alter table public.categories   add column if not exists deleted_at timestamptz null;
alter table public.produits     add column if not exists updated_at timestamptz not null default now();
alter table public.produits     add column if not exists deleted_at timestamptz null;
alter table public.prix         add column if not exists updated_at timestamptz not null default now();
alter table public.prix         add column if not exists deleted_at timestamptz null;
alter table public.stocks       add column if not exists updated_at timestamptz not null default now();
alter table public.stocks       add column if not exists deleted_at timestamptz null;
alter table public.clients      add column if not exists updated_at timestamptz not null default now();
alter table public.clients      add column if not exists deleted_at timestamptz null;
alter table public.ventes       add column if not exists updated_at timestamptz not null default now();
alter table public.ventes       add column if not exists deleted_at timestamptz null;
alter table public.lignes_vente add column if not exists updated_at timestamptz not null default now();
alter table public.lignes_vente add column if not exists deleted_at timestamptz null;
alter table public.alertes_sync add column if not exists updated_at timestamptz not null default now();
alter table public.alertes_sync add column if not exists deleted_at timestamptz null;

-- 5. Attachement du trigger updated_at sur toutes les tables
drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at before update on public.categories
for each row execute function public.set_updated_at();

drop trigger if exists trg_produits_updated_at on public.produits;
create trigger trg_produits_updated_at before update on public.produits
for each row execute function public.set_updated_at();

drop trigger if exists trg_prix_updated_at on public.prix;
create trigger trg_prix_updated_at before update on public.prix
for each row execute function public.set_updated_at();

drop trigger if exists trg_stocks_updated_at on public.stocks;
create trigger trg_stocks_updated_at before update on public.stocks
for each row execute function public.set_updated_at();

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at before update on public.clients
for each row execute function public.set_updated_at();

drop trigger if exists trg_ventes_updated_at on public.ventes;
create trigger trg_ventes_updated_at before update on public.ventes
for each row execute function public.set_updated_at();

drop trigger if exists trg_lignes_vente_updated_at on public.lignes_vente;
create trigger trg_lignes_vente_updated_at before update on public.lignes_vente
for each row execute function public.set_updated_at();

drop trigger if exists trg_alertes_sync_updated_at on public.alertes_sync;
create trigger trg_alertes_sync_updated_at before update on public.alertes_sync
for each row execute function public.set_updated_at();

-- 6. Index de pagination incrémentale (updated_at > derniere_synchro) et recherche
create index if not exists idx_categories_updated_at   on public.categories (updated_at asc, id asc);
create index if not exists idx_produits_updated_at     on public.produits (updated_at asc, id asc);
create index if not exists idx_produits_code_barre     on public.produits (code_barre);
create index if not exists idx_prix_updated_at         on public.prix (updated_at asc, id asc);
create index if not exists idx_stocks_updated_at       on public.stocks (updated_at asc, produit_id, boutique_id);
create index if not exists idx_clients_updated_at      on public.clients (updated_at asc, id asc);
create index if not exists idx_ventes_updated_at       on public.ventes (updated_at asc, id asc);
create index if not exists idx_alertes_sync_updated_at on public.alertes_sync (updated_at asc, id asc);
create index if not exists idx_alertes_sync_statut     on public.alertes_sync (statut, date desc);

-- 7. RPC idempotente enregistrer_vente (ON CONFLICT DO NOTHING + détection écarts stock/prix)
create or replace function public.enregistrer_vente(
  vente jsonb,
  lignes jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_id uuid := (vente->>'id')::uuid;
  v_boutique_id text := coalesce(vente->>'boutique_id', 'b1');
  v_ticket text := coalesce(vente->>'ticket_number', v_id::text);
  v_inserted_id uuid;
  l jsonb;
  v_prod_id uuid;
  v_qty numeric;
  v_sale_price numeric;
  v_server_price numeric;
  v_prod_name text;
  v_new_stock numeric;
begin
  -- Insertion idempotente : les doublons renvoyés après coupure réseau sont ignorés proprement
  insert into public.ventes (
    id, boutique_id, ticket_number, vendeur_id, vendeur_nom,
    client_id, sous_total, remise, tva, total,
    montant_paye, monnaie_rendue, statut, created_at
  ) values (
    v_id,
    v_boutique_id,
    v_ticket,
    coalesce(vente->>'vendeur_id', ''),
    coalesce(vente->>'vendeur_nom', 'Vendeur'),
    nullif(vente->>'client_id', '')::uuid,
    coalesce((vente->>'sous_total')::numeric, 0),
    coalesce((vente->>'remise')::numeric, 0),
    coalesce((vente->>'tva')::numeric, 0),
    coalesce((vente->>'total')::numeric, 0),
    coalesce((vente->>'montant_paye')::numeric, 0),
    coalesce((vente->>'monnaie_rendue')::numeric, 0),
    coalesce(vente->>'sale_status', 'COMPLETED'),
    coalesce((vente->>'created_at')::timestamptz, now())
  )
  on conflict (id) do nothing
  returning id into v_inserted_id;

  -- Si déjà existante, retourner succès idempotent sans re-décrémenter le stock
  if v_inserted_id is null then
    return jsonb_build_object('status', 'already_exists', 'vente_id', v_id);
  end if;

  -- Traiter chaque ligne : préserver le prix facturé, déduire le stock et alerter en cas d'écart
  for l in select * from jsonb_array_elements(coalesce(lignes, '[]'::jsonb))
  loop
    v_prod_id := (l->>'produit_id')::uuid;
    v_qty := coalesce((l->>'quantite')::numeric, 0);
    v_sale_price := coalesce((l->>'prix_unitaire')::numeric, 0);
    v_prod_name := coalesce(l->>'produit_nom', 'Produit');

    insert into public.lignes_vente (
      id, vente_id, produit_id, produit_nom, sku,
      prix_unitaire, prix_achat, quantite, remise_pourcent, total
    ) values (
      coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
      v_id,
      v_prod_id,
      v_prod_name,
      coalesce(l->>'sku', ''),
      v_sale_price,
      coalesce((l->>'prix_achat')::numeric, 0),
      v_qty,
      coalesce((l->>'remise_pourcent')::numeric, 0),
      coalesce((l->>'total')::numeric, 0)
    )
    on conflict (id) do nothing;

    -- Vérifier écart de prix sans jamais modifier la ligne de vente
    select p.prix_vente, p.nom into v_server_price, v_prod_name
    from public.produits p
    where p.id = v_prod_id;

    if v_server_price is not null and v_qty > 0 and round(v_server_price) <> round(v_sale_price) then
      insert into public.alertes_sync (
        boutique_id, type, produit_id, produit_nom, vente_id, vente_ticket, message, statut
      ) values (
        v_boutique_id,
        'ECART_PRIX',
        v_prod_id,
        v_prod_name,
        v_id,
        v_ticket,
        format('Prix catalogue serveur (%s) différent du prix vendu (%s) pour %s. Prix de vente conservé.', v_server_price, v_sale_price, v_ticket),
        'NOUVELLE'
      );
    end if;

    -- Décrémenter le stock sans bloquer : si négatif, accepter la vente et créer une alerte
    insert into public.stocks (produit_id, boutique_id, quantite)
    values (v_prod_id, v_boutique_id, -v_qty)
    on conflict (produit_id, boutique_id)
    do update set quantite = public.stocks.quantite - v_qty
    returning quantite into v_new_stock;

    update public.produits
    set stock = coalesce((select sum(s.quantite) from public.stocks s where s.produit_id = v_prod_id), 0)
    where id = v_prod_id;

    if v_qty > 0 and v_new_stock < 0 then
      insert into public.alertes_sync (
        boutique_id, type, produit_id, produit_nom, vente_id, vente_ticket, message, statut
      ) values (
        v_boutique_id,
        'ECART_STOCK',
        v_prod_id,
        v_prod_name,
        v_id,
        v_ticket,
        format('Stock négatif (%s) sur %s après synchro du ticket %s. Vente acceptée.', v_new_stock, v_prod_name, v_ticket),
        'NOUVELLE'
      );
    end if;
  end loop;

  return jsonb_build_object('status', 'inserted', 'vente_id', v_id);
end;
$$;
