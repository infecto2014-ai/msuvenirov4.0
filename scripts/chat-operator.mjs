import { openSimulator } from './chat-mock.mjs';

let simulator;
try {
  const [command, argument, ...words] = process.argv.slice(2);
  simulator = openSimulator();
  if (command === 'list') console.log(JSON.stringify(simulator.list(), null, 2));
  else if (command === 'reply') {
    await simulator.reply(Number(argument), words.join(' '));
    console.log('Обновление принято локальным webhook.');
  } else if (command === 'next') simulator.next(argument);
  else throw new Error('Используйте list, reply ID "ответ" или next ok|rejected|unknown.');
} catch (error) {
  console.error(error.code ? 'Проверьте, что локальный чат запущен из этой рабочей копии.' : error.message);
  process.exitCode = 1;
} finally {
  simulator?.close();
}
