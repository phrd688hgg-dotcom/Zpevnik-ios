# Kapelní Zpěvník (Webová aplikace)

Kompletní webový zpěvník navržený pro zkušebnu i pódium (PC, tablet/iPad, mobil).

## Co obsahuje
- **Backend (`server.js`)**: Node.js + Express + Cheerio scraper, který obchází CORS a umí stáhnout a naparsovat písně s akordy z českých internetových zpěvníků (*Velký zpěvník*, *Supermusic*, *Písničky-akordy* apod.).
- **Frontend (`public/`)**:
  - Zobrazení akordů přesně nad slabikami textu (formát ChordPro `[Akord]Slovo` + automatický převodník z běžného textu s akordy nad řádkem).
  - **Transpozice akordů** o libovolný počet půltónů (včetně české notace **H / B** a lomítkových akordů).
  - **Pódiový režim**: tmavý/světlý režim, změna velikosti písma, plynulý **Auto-scroll** s regulací rychlosti a **Wake Lock** proti zhasnutí obrazovky.
  - **Playlisty / Setlisty**, vyhledávání, poznámky k písním (kapodastr, BPM, nástupy) a **Export/Import JSON** zálohy.

## Jak aplikaci spustit

1. Nainstalujte **Node.js** (pokud jej ještě nemáte).
2. Rozbalte tento archiv a v terminálu otevřete složku `zpevnik_app`.
3. Nainstalujte závislosti:
   ```bash
   npm install
   ```
4. Spusťte server:
   ```bash
   npm start
   ```
5. Otevřete v prohlížeči adresu **`http://localhost:3000`** (nebo z iPadu/mobilu na stejné Wi-Fi přes IP adresu počítače, např. `http://192.168.1.XX:3000`).

## Novinky ve verzi 1.1
- **Vyhledávání na internetu** přímo v aplikaci (tlačítko 🌐, nebo + Píseň → Hledat). Hledá se v doménách ze `sources.json` (brnkni.cz, akordy.kytary.cz, pisnicky-akordy.cz, supermusic.cz). Další web přidáš řádkem do souboru.
- Stažená píseň se zkontroluje, uloží do knihovny a přidá do playlistu. Data zůstávají v zařízení, takže fungují i offline.
- Server stahuje **jen povolené domény** a má limit dotazů. Stahuj pro osobní použití a dodržuj podmínky těch webů.
- **Offline / instalace na plochu:** vyžaduje HTTPS (nebo localhost). Přes `http://IP-počítače:3000` na iPadu se zpěvník spustí, ale bez offline režimu a bez zámku displeje. Pro ostré použití nasaď na HTTPS hosting (Render, Railway, Fly.io) a na iPadu dej Sdílet → Přidat na plochu.

## Známá omezení
- Vyhledávání používá DuckDuckGo, takže po mnoha dotazech může dočasně omezit odpovědi. Pak vlož odkaz ručně.
- Extrakce akordů je obecná a nebyla testována na všech webech. Vždy text zkontroluj před uložením.
- Píseň patří jen do jednoho playlistu a playlisty nelze řadit (další krok vývoje).
