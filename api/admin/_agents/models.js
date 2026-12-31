/* The models the panel offers, and what they cost in US dollars per
   million tokens (list price, December 2026). The only place that says so. */
'use strict';

const MODELS = [
    { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', input: 4, output: 20, note: 'Recomendado para procurar bugs e ideias.' },
    { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', input: 2, output: 10, note: 'Tarefas normais, por metade do preço.' },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', input: 0.1, output: 0.5, note: 'Tarefas rápidas e simples. Os pedidos com mais de 100 mil tokens de entrada custam cinco vezes mais.' },
    { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', input: 8, output: 40, note: 'O mais caro: o dobro do Opus. Só para problemas muito difíceis.' },
];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

module.exports = { MODELS, EFFORTS };
