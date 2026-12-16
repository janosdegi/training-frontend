import {inject, Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';

export interface Visitor {
  id: number;
  visitorNumber: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
}

@Injectable({ providedIn: 'root' })
export class VisitorApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/visitors';

  getVisitors(): Observable<Visitor[]> {
    return this.http.get<Visitor[]>(
      `${this.baseUrl}`
    );
  }


}
