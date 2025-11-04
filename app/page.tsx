"use client";

import { useState, useEffect, useRef } from "react";
import { Check, Circle, Plus, Trash2, Pencil, X, Image as ImageIcon, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { User } from "@supabase/supabase-js";

type Todo = {
  id: number;
  user_id: string;
  text: string;
  completed: boolean;
  image_url: string | null;
  created_at: string;
  updated_at: string;
};

export default function Home() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [newTodo, setNewTodo] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const fileInputRefs = useRef<{ [key: number]: HTMLInputElement | null }>({});
  const router = useRouter();
  const supabase = createClient();

  // 获取用户的 todos
  const fetchTodos = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('todos')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setTodos(data || []);
    } catch (error) {
      console.error('获取 todos 失败:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // 获取当前用户
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      if (user) {
        fetchTodos(user.id);
      } else {
        setIsLoading(false);
      }
    });

    // 监听认证状态变化
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchTodos(session.user.id);
      } else {
        setTodos([]);
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Realtime 订阅 - 监听 todos 表的变化
  useEffect(() => {
    if (!user) return;

    // 订阅 todos 表的实时变化
    const channel = supabase
      .channel('todos_changes')
      .on(
        'postgres_changes',
        {
          event: '*', // 监听所有事件：INSERT, UPDATE, DELETE
          schema: 'public',
          table: 'todos',
          filter: `user_id=eq.${user.id}` // 只监听当前用户的数据
        },
        (payload) => {
          console.log('Realtime 事件:', payload);
          
          if (payload.eventType === 'INSERT') {
            // 新增 todo
            const newTodo = payload.new as Todo;
            setTodos((prevTodos) => {
              // 检查是否已存在，避免重复添加
              const exists = prevTodos.some(t => t.id === newTodo.id);
              if (exists) return prevTodos;
              return [newTodo, ...prevTodos];
            });
          } else if (payload.eventType === 'UPDATE') {
            // 更新 todo
            const updatedTodo = payload.new as Todo;
            setTodos((prevTodos) =>
              prevTodos.map(todo =>
                todo.id === updatedTodo.id ? updatedTodo : todo
              )
            );
          } else if (payload.eventType === 'DELETE') {
            // 删除 todo
            const deletedTodo = payload.old as Todo;
            setTodos((prevTodos) =>
              prevTodos.filter(todo => todo.id !== deletedTodo.id)
            );
          }
        }
      )
      .subscribe((status) => {
        console.log('Realtime 订阅状态:', status);
      });

    // 清理订阅
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const addTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // 检查用户是否登录
    if (!user) {
      router.push("/auth/login");
      return;
    }
    
    if (newTodo.trim()) {
      try {
        const { error } = await supabase
          .from('todos')
          .insert([
            { 
              user_id: user.id, 
              text: newTodo.trim(),
              completed: false 
            }
          ]);

        if (error) throw error;
        
        // Realtime 会自动更新本地状态，不需要手动添加
        setNewTodo("");
      } catch (error) {
        console.error('添加 todo 失败:', error);
      }
    }
  };

  const toggleTodo = async (id: number) => {
    const todo = todos.find(t => t.id === id);
    if (!todo) return;

    // 先乐观更新本地状态，提升用户体验
    setTodos(todos.map(t => 
      t.id === id ? { ...t, completed: !t.completed } : t
    ));

    try {
      const { error } = await supabase
        .from('todos')
        .update({ completed: !todo.completed })
        .eq('id', id)
        .eq('user_id', user?.id); // 确保只更新当前用户的数据

      if (error) throw error;
      
      // Realtime 会自动同步到其他设备
    } catch (error) {
      console.error('更新 todo 状态失败:', error);
      // 如果失败，回滚本地状态
      setTodos(todos.map(t => 
        t.id === id ? { ...t, completed: todo.completed } : t
      ));
    }
  };

  const deleteTodo = async (id: number) => {
    // 先乐观删除本地状态
    const deletedTodo = todos.find(t => t.id === id);
    setTodos(todos.filter(todo => todo.id !== id));

    try {
      const { error } = await supabase
        .from('todos')
        .delete()
        .eq('id', id)
        .eq('user_id', user?.id); // 确保只删除当前用户的数据

      if (error) throw error;

      // Realtime 会自动同步到其他设备
    } catch (error) {
      console.error('删除 todo 失败:', error);
      // 如果失败，恢复本地状态
      if (deletedTodo) {
        setTodos([...todos, deletedTodo]);
      }
    }
  };

  const startEditing = (todo: Todo) => {
    setEditingId(todo.id);
    setEditText(todo.text);
  };

  const saveEdit = async () => {
    if (editText.trim() && editingId) {
      const oldText = todos.find(t => t.id === editingId)?.text;
      
      // 先乐观更新本地状态
      setTodos(todos.map(todo =>
        todo.id === editingId ? { ...todo, text: editText.trim() } : todo
      ));
      setEditingId(null);
      setEditText("");

      try {
        const { error } = await supabase
          .from('todos')
          .update({ text: editText.trim() })
          .eq('id', editingId)
          .eq('user_id', user?.id); // 确保只更新当前用户的数据

        if (error) throw error;

        // Realtime 会自动同步到其他设备
      } catch (error) {
        console.error('更新 todo 失败:', error);
        // 如果失败，回滚本地状态
        if (oldText && editingId) {
          setTodos(todos.map(todo =>
            todo.id === editingId ? { ...todo, text: oldText } : todo
          ));
        }
      }
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
  };

  // 上传图片到 Supabase Storage
  const uploadImage = async (todoId: number, file: File) => {
    if (!user) return;

    try {
      setUploadingId(todoId);

      // 生成唯一文件名
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}.${fileExt}`;
      const filePath = `${user.id}/${fileName}`;

      // 上传文件到 my-todo bucket
      const { error: uploadError } = await supabase.storage
        .from('my-todo')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false
        });

      if (uploadError) throw uploadError;

      // 获取公共 URL
      const { data: { publicUrl } } = supabase.storage
        .from('my-todo')
        .getPublicUrl(filePath);

      // 更新数据库中的 image_url
      const { error: updateError } = await supabase
        .from('todos')
        .update({ image_url: publicUrl })
        .eq('id', todoId)
        .eq('user_id', user.id);

      if (updateError) throw updateError;

      // Realtime 会自动同步更新
      // 但为了即时反馈，也更新本地状态
      setTodos(todos.map(todo =>
        todo.id === todoId ? { ...todo, image_url: publicUrl } : todo
      ));
    } catch (error) {
      console.error('上传图片失败:', error);
      alert('上传图片失败，请重试');
    } finally {
      setUploadingId(null);
    }
  };

  // 删除图片
  const deleteImage = async (todoId: number, imageUrl: string) => {
    if (!user) return;

    try {
      // 从 URL 中提取文件路径
      const urlParts = imageUrl.split('/');
      const filePath = `${user.id}/${urlParts[urlParts.length - 1]}`;

      // 从 Storage 中删除文件
      const { error: deleteError } = await supabase.storage
        .from('my-todo')
        .remove([filePath]);

      if (deleteError) throw deleteError;

      // 更新数据库，移除 image_url
      const { error: updateError } = await supabase
        .from('todos')
        .update({ image_url: null })
        .eq('id', todoId)
        .eq('user_id', user.id);

      if (updateError) throw updateError;

      // Realtime 会自动同步更新
      // 但为了即时反馈，也更新本地状态
      setTodos(todos.map(todo =>
        todo.id === todoId ? { ...todo, image_url: null } : todo
      ));
    } catch (error) {
      console.error('删除图片失败:', error);
      alert('删除图片失败，请重试');
    }
  };

  // 处理文件选择
  const handleFileChange = (todoId: number, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // 验证文件类型
    if (!file.type.startsWith('image/')) {
      alert('请上传图片文件');
      return;
    }

    // 验证文件大小（限制为 5MB）
    if (file.size > 5 * 1024 * 1024) {
      alert('图片大小不能超过 5MB');
      return;
    }

    uploadImage(todoId, file);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md">
        <div className="bg-white/10 backdrop-blur-lg rounded-2xl shadow-xl p-6">
          <h1 className="text-3xl font-bold text-white mb-8 text-center">
            大亮 Todo
          </h1>

          <form onSubmit={addTodo} className="mb-6">
            <div className="flex gap-2">
              <input
                type="text"
                value={newTodo}
                onChange={(e) => setNewTodo(e.target.value)}
                placeholder="开始添加一个新任务吧！"
                className="flex-1 px-4 py-2 rounded-lg bg-white/20 border border-white/30 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
              />
              <button
                type="submit"
                className="p-2 rounded-lg bg-white/20 hover:bg-white/30 transition-colors duration-200 text-white"
              >
                <Plus className="w-6 h-6" />
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {todos.map((todo) => (
              <div
                key={todo.id}
                className={cn(
                  "group p-3 rounded-lg transition-all duration-300",
                  "bg-white/10 hover:bg-white/20",
                  todo.completed && "opacity-75"
                )}
              >
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => toggleTodo(todo.id)}
                    className="text-white hover:scale-110 transition-transform duration-200"
                  >
                    {todo.completed ? (
                      <Check className="w-6 h-6" />
                    ) : (
                      <Circle className="w-6 h-6" />
                    )}
                  </button>
                  
                  {editingId === todo.id ? (
                    <div className="flex-1 flex gap-2">
                      <input
                        type="text"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="flex-1 px-3 py-1 rounded bg-white/20 border border-white/30 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit();
                          if (e.key === 'Escape') cancelEdit();
                        }}
                      />
                      <button
                        onClick={saveEdit}
                        className="p-1 text-white hover:text-green-300 transition-colors"
                      >
                        <Check className="w-5 h-5" />
                      </button>
                      <button
                        onClick={cancelEdit}
                        className="p-1 text-white hover:text-red-300 transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <span
                      className={cn(
                        "flex-1 text-white transition-all duration-300",
                        todo.completed && "line-through opacity-75"
                      )}
                    >
                      {todo.text}
                    </span>
                  )}
                  
                  {editingId !== todo.id && (
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <button
                        onClick={() => startEditing(todo)}
                        className="p-1 text-white hover:text-blue-300 transition-colors"
                        title="编辑"
                      >
                        <Pencil className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => deleteTodo(todo.id)}
                        className="p-1 text-white hover:text-red-300 transition-colors"
                        title="删除"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  )}
                </div>
                
                {/* 图片显示和上传区域 */}
                {editingId !== todo.id && (
                  <div className="mt-2">
                    {todo.image_url ? (
                      <div className="relative group/image">
                        <img 
                          src={todo.image_url} 
                          alt="Todo 附件"
                          className="rounded-lg max-h-48 w-full object-cover"
                        />
                        <button
                          onClick={() => deleteImage(todo.id, todo.image_url!)}
                          className="absolute top-2 right-2 p-1.5 bg-red-500/80 hover:bg-red-600 rounded-full text-white opacity-0 group-hover/image:opacity-100 transition-opacity"
                          title="删除图片"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          ref={(el) => { fileInputRefs.current[todo.id] = el; }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileChange(todo.id, e)}
                        />
                        <button
                          onClick={() => fileInputRefs.current[todo.id]?.click()}
                          disabled={uploadingId === todo.id}
                          className="flex items-center gap-2 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 transition-colors text-white/70 text-sm disabled:opacity-50"
                          title="上传图片"
                        >
                          {uploadingId === todo.id ? (
                            <>
                              <Upload className="w-4 h-4 animate-pulse" />
                              上传中...
                            </>
                          ) : (
                            <>
                              <ImageIcon className="w-4 h-4" />
                              添加图片
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {!isLoading && todos.length === 0 && (
            <div className="text-center text-white/70 mt-8">
              {user ? "开始计划点什么吧" : "登录后制定 Todo"}
            </div>
          )}
          
          {isLoading && (
            <div className="text-center text-white/70 mt-8">
              加载中...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
