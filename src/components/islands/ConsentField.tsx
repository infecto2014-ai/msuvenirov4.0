type Props = {
  id: string;
  checked: boolean;
  invalid: boolean;
  onChange: (checked: boolean) => void;
};

export default function ConsentField({ id, checked, invalid, onChange }: Props) {
  const error = `${id}-error`;
  return (
    <div class="order-legal">
      <div class="order-consent">
        <input type="checkbox" id={id} name="consent" required checked={checked}
          aria-invalid={invalid} aria-describedby={invalid ? error : undefined}
          onChange={(event) => onChange(event.currentTarget.checked)} />
        <label for={id}>
          Даю <a href="/consent" target="_blank" rel="noopener noreferrer">согласие на обработку персональных данных</a>
        </label>
      </div>
      {invalid && <p class="order-err" id={error} role="alert">Отметьте согласие, чтобы отправить заявку.</p>}
      <p><a href="/privacy" target="_blank" rel="noopener noreferrer">Политика обработки персональных данных</a></p>
    </div>
  );
}
