/**
 * Datas puras (`YYYY-MM-DD`, `YYYY-MM`) das visões do DASH.
 *
 * Tudo em UTC de ponta a ponta (CLAUDE.md, seção Arquitetura): o processo
 * Node roda em UTC em produção e pode estar em outro fuso em dev, então
 * nada aqui usa o construtor local de `Date`.
 */

/** Hoje no calendário de Brasília, em `YYYY-MM-DD`. Depois das 21h o UTC já virou o dia. */
export function hojeBrasilia(agora: Date = new Date()): string {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

export function partes(iso: string): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return { ano: ano ?? 0, mes: mes ?? 1, dia: dia ?? 1 };
}

function formatar(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Quantos dias tem o mês (`mes` de 1 a 12). */
export function diasNoMes(ano: number, mes: number): number {
  // Dia 0 do mês seguinte é o último dia deste.
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** Primeiro dia do mês de `iso` deslocado `deslocamento` meses (negativo volta). */
export function inicioDoMes(iso: string, deslocamento = 0): string {
  const { ano, mes } = partes(iso);
  return formatar(new Date(Date.UTC(ano, mes - 1 + deslocamento, 1)));
}

/** Último dia do mês de `iso` deslocado `deslocamento` meses. */
export function fimDoMes(iso: string, deslocamento = 0): string {
  const { ano, mes } = partes(iso);
  return formatar(new Date(Date.UTC(ano, mes + deslocamento, 0)));
}

/** Dia `dia` do mês de `iso`, limitado ao último dia do mês (dia 31 em fevereiro vira 28 ou 29). */
export function diaDoMes(iso: string, dia: number): string {
  const { ano, mes } = partes(iso);
  return formatar(new Date(Date.UTC(ano, mes - 1, Math.min(dia, diasNoMes(ano, mes)))));
}

/** Véspera de `iso`. */
export function vespera(iso: string): string {
  const { ano, mes, dia } = partes(iso);
  return formatar(new Date(Date.UTC(ano, mes - 1, dia - 1)));
}
