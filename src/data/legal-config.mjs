// Public business facts only. Use the deployment environment for confirmed values.
export function releaseFacts(env) {
  const value = key => env[key]?.trim() || '';
  const days = Number(value('ORDER_RETENTION_DAYS') || (env.PRIVACY_PREVIEW === '1' ? '90' : ''));
  return {
    address: value('OPERATOR_POSTAL_ADDRESS'),
    hosting: value('OPERATOR_HOSTING') || 'Timeweb Cloud, сервер в Новосибирске, Россия',
    processors: value('OPERATOR_PROCESSORS') || 'Timeweb Cloud (размещение сервиса заявок), Яндекс Почта (приём заявок и переписки)',
    retention: Number.isSafeInteger(days) && days > 0 ? `${days} календарных дней` : '',
  };
}
