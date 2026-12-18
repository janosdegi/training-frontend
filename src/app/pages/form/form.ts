import {Component, inject} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import {JsonPipe} from '@angular/common';
import {emailValidator, passwordMismatch} from './form.validator';
import {FromApiService} from '../../services/form-api.service';

@Component({
  selector: 'app-form',
  standalone: true,
  imports: [ReactiveFormsModule, JsonPipe],
  templateUrl: './form.html',
  styleUrl: './form.css'
})
export class FromComponent {

  private readonly fb = inject(FormBuilder);
  formApi: FromApiService = inject(FromApiService);

  readonly form = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', {validators: [Validators.required, Validators.email], asyncValidators:emailValidator, updateOn: 'blur'}],
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', [Validators.required]],
    acceptTerms: [false, [Validators.requiredTrue]],
  },
  {
    validators: passwordMismatch,
  })

  onSubmit() {
    if (!this.form.valid) {
      this.form.markAllAsTouched();
      return;
    }
    console.log(this.form.value);

    //getRawValue - az összes mező értékét visszaadja, beleértve a disabled mezőket is, teljes típussal.
    //{confirmPassword, acceptTerms, ...request} létrehoz egy request nevu objektumot kihagyva belole a felsoroltakat "confirmPassword, acceptTerms"
    const {confirmPassword, acceptTerms, ...request} = this.form.getRawValue();
    this.formApi.createUser(request).subscribe()
  }



  /*
  readonly form = new FormGroup({
    firstName: new FormControl('', { nonNullable: true }), //, Validators.required
    lastName: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    confirmPassword: new FormControl('', { nonNullable: true }),
    acceptTerms: new FormControl(false, { nonNullable: true }),
  });
  */

  //this.form.value

  readonly firstName = new FormControl('');

  doOperations() {
    this.firstName.value;
    this.firstName.setValue('John');
    this.firstName.reset;
    this.firstName.valid;
    this.firstName.touched;
    this.firstName.dirty;
  }

}
