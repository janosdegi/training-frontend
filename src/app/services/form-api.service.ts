import {inject, Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';

export interface CreateUserRequest {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export interface User {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

@Injectable({ providedIn: 'root' })
export class FromApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/users';


  createUser(request:CreateUserRequest): Observable<User> {
    return this.http.post<User>(
      `${this.baseUrl}`,
      request
    );
  }

}
