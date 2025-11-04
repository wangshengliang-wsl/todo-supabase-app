-- ================================
-- 创建 todos 表
-- ================================
CREATE TABLE IF NOT EXISTS public.todos (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  completed BOOLEAN DEFAULT FALSE,
  image_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ================================
-- 创建索引以提高查询性能
-- ================================
CREATE INDEX IF NOT EXISTS todos_user_id_idx ON public.todos(user_id);
CREATE INDEX IF NOT EXISTS todos_created_at_idx ON public.todos(created_at DESC);

-- ================================
-- 启用 Row Level Security (RLS)
-- ================================
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

-- ================================
-- 创建 RLS 策略
-- ================================

-- 策略 1: 用户只能查看自己的 todos
CREATE POLICY "用户只能查看自己的 todos"
  ON public.todos
  FOR SELECT
  USING (auth.uid() = user_id);

-- 策略 2: 用户只能插入自己的 todos
CREATE POLICY "用户只能创建自己的 todos"
  ON public.todos
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 策略 3: 用户只能更新自己的 todos
CREATE POLICY "用户只能更新自己的 todos"
  ON public.todos
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 策略 4: 用户只能删除自己的 todos
CREATE POLICY "用户只能删除自己的 todos"
  ON public.todos
  FOR DELETE
  USING (auth.uid() = user_id);

-- ================================
-- 创建更新 updated_at 的触发器函数
-- ================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ================================
-- 创建触发器
-- ================================
DROP TRIGGER IF EXISTS set_updated_at ON public.todos;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.todos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ================================
-- 授予权限（可选，通常 Supabase 会自动处理）
-- ================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON public.todos TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ================================
-- 如果表已存在，添加 image_url 列（可选）
-- ================================
-- ALTER TABLE public.todos ADD COLUMN IF NOT EXISTS image_url TEXT;
