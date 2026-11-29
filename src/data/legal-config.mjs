// Public business facts only. Use the deployment environment for confirmed values.
export function releaseFacts(env) {
  const value = key => env[key]?.trim() || '';
  const days = Number(value('ORDER_RETENTION_DAYS') || (env.PRIVACY_PREVIEW === '1' ? '30' : ''));
  return {
    address: value('OPERATOR_POSTAL_ADDRESS'),
    hosting: value('OPERATOR_HOSTING') || 'Timeweb, основной сервер в Москве, Россия',
    processors: value('OPERATOR_PROCESSORS') || 'Timeweb (размещение сервиса заявок), Яндекс Почта (письма, которые вы отправляете мастерской)',
    retention: Number.isSafeInteger(days) && days > 0 ? `${days} календарных дней` : '',
  };
}
