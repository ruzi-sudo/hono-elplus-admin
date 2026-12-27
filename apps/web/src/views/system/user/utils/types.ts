interface FormItemProps {
  id?: number;
  /** 用于判断是`新增`还是`修改` */
  title: string;
  username: string;
  password: string;
  email: string;
  roleId?: number | null;
  roleName?: string;
  status: number;
  singleSession: number;
  twoFactorEnabled: number;
  twoFactorConfirmedAt?: string | null;
  remark: string;
}
interface FormProps {
  formInline: FormItemProps;
}

export type { FormItemProps, FormProps };
