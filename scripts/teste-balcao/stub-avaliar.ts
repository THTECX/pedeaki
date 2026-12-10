export const supabase = { rpc: async (nome: string, args: any) => {
    const b = (globalThis as any).banco; b.chamadas.push([nome, args]);
    return { data: nome === 'pedido_entrega' ? b.entrega : { ok: true }, error: null };
} };
