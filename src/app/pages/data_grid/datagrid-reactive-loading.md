# Angular – Reactive Visitor Data Loading

> Referenciaanyag a `DataGridComponent` komponenshez. Angular Signals + RxJS, route nélkül, újratölthető HTTP-adatlekéréssel.

## 1. Mi a megoldandó probléma?

A legegyszerűbb esetben a komponens létrehozásakor egyszer lekérjük a látogatókat:

```typescript
readonly visitors = toSignal(
  this.visitorApi.getVisitors(),
  { initialValue: [] }
);
```

A `getVisitors()` egy `Observable<Visitor[]>` típusú értéket ad vissza. A `toSignal()` azonnal feliratkozik rá, elindul a HTTP-kérés, majd a szerver válasza a Signal aktuális értékévé válik. A HTTP Observable ezután normál esetben lezárul, a Signal pedig megőrzi az utolsó értéket.

A probléma: ezen a már lezárult adatfolyamon keresztül nem indíthatunk újabb kérést. Pedig a lista újratöltésére szükségünk lehet új látogató regisztrálásakor, módosításkor, törléskor vagy a Refresh gomb megnyomásakor.

A megoldás egy hosszú életű, eseményvezérelt Observable adatfolyam, amely minden újratöltési eseményre új HTTP-kérést indít. (mermaid plugin install needed)

```mermaid
flowchart TD
    A[Komponens létrehozása] --> C[reload$ adatfolyam]
    B[reload / Refresh] --> C
    C --> D[switchMap]
    D --> E[VisitorApiService.getVisitors]
    E --> F[HTTP Observable: Visitor tömb]
    F --> G[toSignal]
    G --> H[visitors Signal]
    H --> I[Angular Template]
```

## 2. Első lépés – Observable → Signal

A service feladata a HTTP-kommunikáció. Egy egyszerű példa:

```typescript
getVisitors(): Observable<Visitor[]> {
  return this.http.get<Visitor[]>(this.apiUrl);
}
```

A komponensben:

```typescript
readonly visitors = toSignal(
  this.visitorApi.getVisitors(),
  { initialValue: [] }
);
```

- Az `HttpClient.get()` Observable-t ad vissza. A kérés a feliratkozáskor indul el.
- A `toSignal()` automatikusan feliratkozik az Observable-re, és Signal formájában tárolja a legutoljára kibocsátott értékét.
- Az `initialValue: []` biztosítja, hogy az első HTTP-válasz előtt is tömböt olvashasson a template.
- Ha a template olvassa a Signalt, az Angular nyomon követi ezt a függőséget, és az érték változásakor frissítheti a template-et.
- A `toSignal()` alapértelmezésben a létrehozásához tartozó injection context megszűnésekor automatikusan leiratkozik. A komponens mezőinicializálója megfelelő hely erre.

```mermaid
flowchart TD
    A[HttpClient.get] --> B[Observable]
    B --> C[toSignal: feliratkozás és értéktárolás]
    C --> D[Signal]
    D --> E[Template: visitors olvasása]
```

## 3. Második lépés – Subject, startWith, switchMap

```typescript
private readonly reload$ = new Subject<void>();

readonly visitors = toSignal(
  this.reload$.pipe(
    startWith(null),
    switchMap(() => this.visitorApi.getVisitors())
  ),
  { initialValue: [] }
);

reload(): void {
  this.reload$.next();
}
```

### Subject

```typescript
private readonly reload$ = new Subject<void>();
```

A `Subject` olyan Observable, amelybe mi magunk is küldhetünk eseményeket. A `void` azt jelenti, hogy nem adatot akarunk továbbítani, csak egy eseményt kiváltani.

```typescript
this.reload$.next();
```

Ez gyakorlatilag azt jelenti: **töltsd újra az adatokat!** A `$` végződés elnevezési konvenció az Observable-ök jelölésére.

### pipe()

```typescript
this.reload$.pipe(...)
```

A `pipe()` segítségével operátorokat kapcsolunk össze. A forrás által kibocsátott eseményeket az operátorok sorban feldolgozzák. A `pipe()` egy új Observable-t ad vissza; önmagában nem indítja el a feliratkozást.

### startWith()

```typescript
startWith(null)
```

A Subject önmagától nem bocsát ki kezdeti eseményt. A `startWith()` feliratkozáskor egy kezdeti értéket bocsát ki, ezért a komponens létrehozásakor máris elindul az első HTTP-kérés. A `null` itt csak trigger, a `switchMap()` nem használja fel az értékét. A `startWith(undefined)` is megfelelő lenne.

**A két kezdeti érték nem ugyanazt szolgálja:**

| Kifejezés | Szerep |
| --- | --- |
| `startWith(null)` | Elindítja az első adatlekérést. |
| `{ initialValue: [] }` | Kezdeti értéket ad a Signalnak, amíg nem érkezik adat. |

### switchMap()

```typescript
switchMap(() => this.visitorApi.getVisitors())
```

Minden beérkező esemény hatására meghívja a `getVisitors()` metódust, feliratkozik az általa visszaadott belső Observable-re, és az eredményét továbbítja a külső adatfolyam kimenetére.

Ha közben új trigger érkezik, a `switchMap()` leiratkozik a korábbi belső Observable-ről, és feliratkozik az újra. Így egy régebbi kérés később megérkező eredménye nem írhatja felül az aktuális kérés eredményét. Angular HttpClient esetén a leiratkozás a még folyamatban lévő kliensoldali kérést is megszakítja; ez nem jelenti azt, hogy a szerver biztosan leállítja a feldolgozását.

```mermaid
sequenceDiagram
    participant T as Trigger
    participant S as switchMap
    participant H as HTTP API
    participant V as visitors Signal
    T->>S: startWith(null)
    S->>H: GET A
    T->>S: reload$.next()
    S-->>H: A leiratkozás / megszakítás
    S->>H: GET B
    H-->>S: B eredménye (Visitor[])
    S->>V: Signal frissítése
```

**Külső és belső Observable:** a `reload$` hosszú életű adatfolyam, amely újratöltési eseményeket továbbít. A `getVisitors()` rövid életű adatfolyam, amely az aktuális HTTP-kérés eredményét adja vissza. A belső adatfolyam lezárulása nem zárja le a külsőt.

## 4. Harmadik lépés – catchError és of

### Miért szükséges?

Ha a backend nem elérhető vagy HTTP-hibát ad, a kezeletlen hiba a `switchMap()`-en keresztül a teljes adatfolyamba továbbterjedhet. Az adatfolyam hibával lezárul, a további `reload$.next()` események már nem indítanak új kérést, és a `toSignal()` által létrehozott Signal olvasása is hibát dobhat.

```typescript
readonly loadError = signal<string | null>(null);

readonly visitors = toSignal(
  this.reload$.pipe(
    startWith(null),
    switchMap(() =>
      this.visitorApi.getVisitors().pipe(
        catchError(() => {
          this.loadError.set('LOAD ERROR');
          return of([]);
        })
      )
    )
  ),
  { initialValue: [] }
);
```

A `catchError()` elkapja a hibát, és a hibás Observable-t egy másik Observable-lel helyettesíti. Az `of([])` egy üres tömböt kibocsátó Observable-t hoz létre, amely ezt követően lezárul. A Signal értéke így `[]` lesz.

### Miért a switchMap-en belül?

```mermaid
flowchart TB
    subgraph GOOD[Helyes: belső catchError]
        direction TB
        A[reload$] --> B[switchMap]
        B --> C[HTTP request]
        C -->|Siker| E[toSignal]
        C -->|Hiba| D[catchError: of üres tömb]
        D --> E
        D -.-> F[A külső adatfolyam tovább él]
    end
    subgraph BAD[Nem megfelelő ehhez a célhoz: külső catchError]
        direction TB
        G[reload$] --> H[switchMap]
        H --> I[HTTP request]
        I -->|Siker| K[toSignal]
        I -->|Hiba| J[catchError: of üres tömb]
        J --> K
        J -.-> L[A teljes kimeneti adatfolyam lezárul]
    end
```

A belső `catchError()` csak az aktuális HTTP-kérés hibáját kezeli. A külső adatfolyam tovább él, így később ismét lekérhetjük az adatokat. Ha a `switchMap()` után helyeznénk el a `catchError(() => of([]))` operátort, hiba esetén az egész kimeneti adatfolyamot helyettesítenénk a rövid életű `of([])` Observable-lel.

## 5. Negyedik lépés – tap és loading state

### Mi a probléma?

Sikertelen lekérés után a hibaüzenetet törölni kell az újabb próbálkozáskor. Emellett tudnunk kell, mikor van folyamatban HTTP-kérés, például egy loading spinner megjelenítéséhez.

```typescript
readonly loadError = signal<string | null>(null);
readonly loading = signal(false);
```

Minden új kérés előtt:

```typescript
this.loadError.set(null);
this.loading.set(true);
```

Sikeres válasz esetén:

```typescript
tap(() => this.loading.set(false))
```

A `tap()` mellékhatást (side effect) hajt végre, anélkül, hogy megváltoztatná az adatfolyamban továbbított értéket. A `Visitor[]` változatlanul továbbhalad a `toSignal()` felé.

Hiba esetén a `catchError()` állítja vissza a loading állapotot, beállítja a hibaüzenetet, és üres tömböt ad vissza.

```mermaid
flowchart TD
    A[Újratöltési esemény] --> B[Korábbi hiba törlése]
    B --> C[loading = true]
    C --> D[HTTP kérés]
    D -->|Siker| E[tap: loading = false]
    D -->|Hiba| F[catchError: loadError beállítása]
    F --> G[loading = false]
    G --> H[of: üres tömb]
    E --> I[toSignal: Visitor tömb]
    H --> I
    I --> J[Template frissítése]
```

| Operátor | Feladata |
| --- | --- |
| `map()` | A kibocsátott érték átalakítása. |
| `tap()` | Mellékhatás végrehajtása az érték megváltoztatása nélkül. |
| `switchMap()` | Új belső Observable-re váltás, az előzőről leiratkozással. |
| `catchError()` | Hiba kezelése és helyettesítő Observable visszaadása. |
| `startWith()` | Kezdeti érték kibocsátása feliratkozáskor. |
| `of()` | A megadott értékeket kibocsátó, majd lezáruló Observable létrehozása. |

## 6. Teljes referencia-komponens

A korábban elkészített komponens működését megtartjuk. A `loadError` mező itt nem `private`, hogy a template-ből is olvasható legyen. A kód a jelenlegi `getVisitors(): Observable<Visitor[]>` service-szerződést feltételezi.

```typescript
import {Component, inject, signal} from '@angular/core';
import {ReactiveFormsModule} from '@angular/forms';
import {VisitorApiService} from '../../services/visitor-api.service';
import {toSignal} from '@angular/core/rxjs-interop';
import {startWith, switchMap, Subject, catchError, of, tap} from 'rxjs';

@Component({
  selector: 'app-datagrid',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './datagrid.html'
})
export class DataGridComponent {

  // A Subject egy Observable, amelybe mi magunk küldhetünk eseményeket.
  // A void azt jelenti, hogy nem adatot továbbítunk,
  // hanem egy újratöltési eseményt váltunk ki.
  private readonly reload$ = new Subject<void>();

  // Az aktuális betöltési hiba. A null azt jelenti, hogy nincs hiba.
  readonly loadError = signal<string | null>(null);

  // Jelzi, hogy folyamatban van-e adatbetöltés.
  readonly loading = signal(false);

  // Dependency Injection: az Angular biztosítja a service példányát.
  visitorApi: VisitorApiService = inject(VisitorApiService);

  // Automatikusan feliratkozik az Observable-re, és az utolsó
  // kibocsátott értéket Signal formájában tárolja.
  // A komponens megszűnésekor automatikusan leiratkozik.
  readonly visitors = toSignal(

    // Külső, hosszú életű adatfolyam.
    // A pipe összekapcsolja az operátorokat.
    this.reload$.pipe(

      // Kezdeti esemény: már a feliratkozáskor elindítja
      // az első HTTP-kérést, reload() meghívása nélkül is.
      startWith(null),

      // Minden triggerre új HTTP Observable-re iratkozik fel.
      // Ha az előző kérés még folyamatban van, leiratkozik róla.
      switchMap(() => {

        // Új adatlekérés előtt töröljük a korábbi hibát.
        this.loadError.set(null);

        // Jelezzük, hogy elkezdődött az adatbetöltés.
        this.loading.set(true);

        // Belső Observable: az aktuális HTTP-kérés adatfolyama.
        return this.visitorApi.getVisitors().pipe(

          // Mellékhatás sikeres válasz esetén.
          // A Visitor[] változatlanul továbbhalad a toSignal felé.
          tap(() => this.loading.set(false)),

          // Csak a belső HTTP Observable hibáját kezeljük,
          // ezért a külső reload$ adatfolyam továbbra is aktív marad.
          catchError((err: Error) => {
            this.loadError.set('LOAD ERROR');
            this.loading.set(false);

            // A hibás Observable helyett egy üres tömböt kibocsátó,
            // majd lezáruló Observable-t adunk vissza.
            return of([]);
          })
        );
      })
    ),

    // A Signal értéke az első HTTP-válasz előtt egy üres tömb.
    { initialValue: [] }
  );

  // Újratöltési eseményt küldünk a Subject-be.
  // reload$ -> switchMap -> HTTP request -> toSignal -> Template
  reload(): void {
    this.reload$.next();
  }
}
```

### Template – egyszerű példa

```html
<button (click)="reload()">Refresh</button>

@if (loading()) {
  <p>Loading...</p>
} @else if (loadError()) {
  <p>{{ loadError() }}</p>
} @else {
  @for (visitor of visitors(); track visitor.visitorNumber) {
    <div>{{ visitor.firstName }} {{ visitor.lastName }}</div>
  } @empty {
    <p>No visitors found.</p>
  }
}
```

A Signalt függvényhívással olvassuk: `visitors()`, `loading()`, `loadError()`. Nem szükséges `async` pipe, mert a template már Signalokat használ, nem közvetlenül Observable-öket.

## 7. A teljes működés időrendben

```mermaid
sequenceDiagram
    participant C as DataGridComponent
    participant R as reload$
    participant S as switchMap
    participant A as Visitor API
    participant V as visitors Signal
    participant U as Template
    C->>S: toSignal feliratkozás / startWith(null)
    S->>C: loadError = null, loading = true
    S->>A: GET visitors
    A-->>S: Visitor[]
    S->>C: tap: loading = false
    S->>V: Új Visitor[] érték
    V-->>U: Template frissítés
    U->>C: Refresh gomb
    C->>R: reload$.next()
    R->>S: Új trigger
    S->>C: loadError = null, loading = true
    S->>A: GET visitors
    A-->>S: HTTP hiba
    S->>C: catchError: hiba, loading = false
    S->>V: of([])
    V-->>U: Hibaállapot megjelenítése
    Note over R,S: A külső adatfolyam továbbra is aktív
```

## 8. Opcionális továbbfejlesztés – finalize()

A jelenlegi komponensben kétszer állítjuk `false` értékre a `loading` Signalt: sikeres válasznál és hiba esetén. A `finalize()` operátor sikeres befejezéskor, hibakor és leiratkozáskor is lefut.

```typescript
// Kiegészítő import: finalize az rxjs csomagból.
switchMap(() => {
  this.loadError.set(null);
  this.loading.set(true);

  return this.visitorApi.getVisitors().pipe(
    catchError(() => {
      this.loadError.set('LOAD ERROR');
      return of([]);
    }),
    finalize(() => this.loading.set(false))
  );
})
```

**Fontos a sorrend:** a `switchMap()` először leiratkozik a korábbi belső Observable-ről (annak `finalize()` operátora ekkor lefut), majd meghívja az új projekciós függvényt. Ezért a `loading.set(true)` a `switchMap()` belsejében legyen. Ha egy előtte elhelyezett `tap()` állítaná be, a régi kérés `finalize()` operátora visszaállíthatná `false`-ra az új kérés indításakor.

Ez opcionális refaktorálás, nem része a fenti teljes referencia-komponensnek.

## 9. Amit érdemes megjegyezni

- **RxJS:** az események és az aszinkron adatfolyam kezelése.
- **Signals:** a komponens aktuális, reaktív állapotának tárolása és megjelenítése.
- **Subject:** trigger, amely bármikor új adatlekérést indíthat.
- **switchMap:** a legfrissebb adatlekérés eredménye számít.
- **Belső catchError:** hiba után is életben tartja a reload adatfolyamot.
- **toSignal:** összeköti az Observable adatfolyamot a Signal-alapú template-tel.

A pattern neve: **Subject-driven reactive data loading with Angular Signals** (leíró elnevezés, nem hivatalos Angular pattern-név).

Az egyszeri HTTP-lekérésből eseményvezérelt, újrahasználható adatbetöltési mechanizmust alakítottunk ki. Ez később szűréssel, rendezéssel, lapozással vagy összetett view modellel is bővíthető.

---

A diagramok Mermaid szintaxissal készültek. GitHub Markdown előnézetben megjeleníthetők; WebStormban a Markdown előnézethez Mermaid-támogatás szükséges. Ha az nincs engedélyezve vagy telepítve, a diagramok forráskódja továbbra is olvasható.
