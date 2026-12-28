import { useState } from 'react';

export default function PasswordInput({
  id,
  name = 'password',
  value,
  onChange,
  autoComplete,
  minLength,
  maxLength = 72,
  ariaDescribedBy,
  dataError,
  enterKeyHint = 'done',
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-wrap">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={maxLength}
        required
        aria-invalid="false"
        aria-describedby={ariaDescribedBy}
        data-error={dataError}
        enterKeyHint={enterKeyHint}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}
