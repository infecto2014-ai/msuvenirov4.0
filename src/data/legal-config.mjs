// Public business facts only. Use the deployment environment for confirmed values.
export function releaseFacts(env) {
  const value = key => env[key]?.trim() || '';
  const days = Number(value('ORDER_RETENTION_DAYS'));
  return {
    address: value('OPERATOR_POSTAL_ADDRESS'),
    hosting: value('OPERATOR_HOSTING') || 'Timeweb, основной сервер в Москве по сведениям оператора. Регион резервных копий уточняется',
    processors: value('OPERATOR_PROCESSORS') || 'Timeweb (сервер), Яндекс (почта для обращений)',
    retention: Number.isSafeInteger(days) && days > 0 ? `${days} календарных дней` : '',
  };
}
