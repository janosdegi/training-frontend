import {Component, inject, signal} from '@angular/core';
import {ReactiveFormsModule} from '@angular/forms';
import {VisitorApiService} from '../../services/visitor-api.service';
import {toSignal} from '@angular/core/rxjs-interop';
import {startWith, switchMap, Subject, catchError, of, tap} from 'rxjs';
import { JsonPipe } from '@angular/common';

@Component({
  selector: 'app-datagrid',
  standalone: true,
  imports: [ReactiveFormsModule, JsonPipe],
  templateUrl: './datagrid.html'
})
export class DataGridComponent {

  // A Subject egy Observable, amelybe mi magunk is küldhetünk eseményeket.
  // A void azt jelenti, hogy nem adatot továbbítunk,
  // hanem kizárólag egy újratöltési eseményt váltunk ki.
  private readonly reload$ = new Subject<void>();

  // Reaktív állapot, amely az aktuális betöltési hibát tárolja.
  // A null azt jelenti, hogy nincs hiba.
  private readonly loadError = signal<string | null>(null);

  // Reaktív állapot, amely jelzi, hogy folyamatban van-e adatbetöltés.
  // A template-ben például loading spinner vezérlésére használható.
  readonly loading = signal(false);

  // Dependency Injection: az Angular biztosítja a service példányát.
  visitorApi: VisitorApiService = inject(VisitorApiService);

  // A toSignal automatikusan feliratkozik az Observable-re,
  // és annak legutolsó kibocsátott értékét Signal formájában tárolja.
  // Új érték érkezésekor az Angular frissíti az érintett template-et.
  // A komponens megszűnésekor a leiratkozás automatikusan megtörténik.
  readonly visitors = toSignal(

    // A reload$ a külső, hosszú életű Observable adatfolyamunk.
    // A pipe segítségével operátorokat kapcsolunk egymás után.
    // Minden kibocsátott esemény végighalad ezeken az operátorokon.
    this.reload$.pipe(

      // A Subject önmagától nem bocsát ki eseményt.
      // A startWith feliratkozáskor kibocsát egy kezdeti értéket,
      // így már a komponens létrehozásakor elindul az első HTTP-kérés.
      // Enélkül csak a reload$.next() meghívásakor történne adatlekérés.
      startWith(null),

      // A switchMap minden beérkező esemény hatására
      // létrehoz egy új belső Observable-t és feliratkozik rá.
      //
      // Ha az előző HTTP-kérés még folyamatban van,
      // leiratkozik annak Observable-jéről, és elindítja az újat.
      // Így egy korábbi kérés később megérkező eredménye
      // nem írhatja felül az aktuális kérés eredményét.
      switchMap(() => {

        // Új adatlekérés előtt töröljük a korábbi hibaüzenetet.
        this.loadError.set(null);

        // Jelezzük, hogy elkezdődött az adatbetöltés.
        this.loading.set(true);

        // Ez a belső Observable adatfolyamunk,
        // amely az aktuális HTTP-kéréshez tartozik.
        //
        // A külső Observable az újratöltési eseményeket,
        // a belső Observable a szervertől érkező adatokat továbbítja.
        return this.visitorApi.getVisitors().pipe(

          // A tap segítségével mellékhatást (side effect)
          // hajthatunk végre anélkül, hogy megváltoztatnánk
          // az adatfolyamban továbbított értéket.
          //
          // Sikeres HTTP-válasz esetén kikapcsoljuk a loading állapotot.
          // A Visitor[] változatlanul továbbhalad a toSignal felé.
          tap(() => {
            console.log('Visitors:', this.visitors);
            this.loading.set(false)
          }),

          // A catchError elkapja a HTTP-kérés során fellépő hibát.
          //
          // Fontos, hogy a switchMap-en BELÜL helyezkedik el,
          // mert csak az aktuális HTTP-kérés hibáját akarjuk kezelni,
          // nem pedig a teljes reaktív adatfolyamét.
          //
          // Így a külső reload$ adatfolyam továbbra is aktív marad,
          // és egy későbbi reload() új HTTP-kérést indíthat.
          catchError((err: Error) => {

            console.error('HTTP ERROR:', err);

            // Beállítjuk a hibajelző Signal értékét.
            this.loadError.set('LOAD ERROR');

            // Sikertelen adatlekérés esetén is
            // megszüntetjük a loading állapotot.
            this.loading.set(false);

            // Az of() létrehoz egy Observable-t,
            // amely kibocsátja a megadott értéket, majd lezárul.
            //
            // A hibás HTTP Observable-t egy üres tömböt
            // kibocsátó Observable-lel helyettesítjük.
            // Ennek eredményeként a visitors Signal értéke [] lesz.
            return of([]);
          })
        );
      })
    ),

    // A Signal kezdeti értéke egy üres tömb,
    // amíg az első HTTP-válasz meg nem érkezik.
    { initialValue: [] }
  );

  // Egy új eseményt küldünk a Subject-be.
  // Ez automatikusan elindítja a teljes adatbetöltési folyamatot:
  //
  // reload$ -> switchMap -> HTTP request -> toSignal -> Template
  //
  // Nem kell manuálisan feliratkoznunk az Observable-re,
  // és nem kell közvetlenül módosítanunk a visitors Signalt.
  reload(): void {
    this.reload$.next();
  }
}
