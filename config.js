// Dane połączenia z bazą Supabase (adres projektu i klucz publiczny "anon/publishable").
// Klucz publiczny może być w tym pliku: dostęp do danych i tak wymaga zalogowania.
window.PV_CONFIG = {
  url: 'https://lopqafdglqravoqfccqi.supabase.co',
  // Filtry „Cechy domu”: grupy z danymi w tabeli pin_cechy ('dom', okolica: 'droga', 'miejscowosc'; później 'rok', 'panele').
  // Bez pola – brak sekcji. 'droga' i 'miejscowosc' publikować dopiero PO wgraniu danych okolicy (sql/20, wgraj_cechy.py --okolica).
  cechy: ['rok', 'panele', 'dom', 'droga', 'miejscowosc'],
  key: 'sb_publishable_QIokPJgvSSXJJ9mtG4bfZg_KJfz0MSA'
};
