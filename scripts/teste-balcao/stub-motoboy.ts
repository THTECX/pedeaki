// Stub do supabaseService para o teste do cadastro do motoboy e do aviso de modo computador (motoboy-cadastro.tsx).
const g: any = globalThis;
export const chamadas: { fn: string; args: any }[] = (g.__chamadas ||= []);
export const respostas: any = (g.__respostas ||= {});
export const supabase: any = {
    rpc: async (fn: string, args: any) => { chamadas.push({ fn, args }); const r = respostas[fn]; return typeof r === 'function' ? r(args) : (r || { data: null, error: { code: 'PGRST202', message: 'sem rpc' } }); },
};
