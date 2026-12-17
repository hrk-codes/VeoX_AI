export const plans={Free:{exports:10,projects:20},Studio:{exports:60,projects:100}} as const;
export type Plan=keyof typeof plans;
export type Workspace={id:string;name:string;plan:Plan;exports:number;projects:number};
export type Account={id:string;email:string;name:string;active:string;cloud:boolean;legacy:number;workspaces:Workspace[]};
