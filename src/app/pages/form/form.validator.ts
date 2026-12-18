import {AbstractControl, ValidationErrors} from '@angular/forms';
import { AsyncValidatorFn } from '@angular/forms';
import { timer, map } from 'rxjs';

export function passwordMismatch(control: AbstractControl): ValidationErrors | null {
  return control.get('password')?.value !== control.get('confirmPassword')?.value
    ? { passwordMismatch: true }
    : null;
}

export const emailValidator: AsyncValidatorFn = control => {
  return timer(1000).pipe(
    map(() => control.value === 'test@example.com'
      ? { emailTaken: true }
      : null
    )
  );
};
