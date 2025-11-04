"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { User } from "@supabase/supabase-js";

export function Header() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    
    // 获取当前用户
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      setIsLoading(false);
    });

    // 监听认证状态变化
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <header className="sticky top-0 z-50 w-full backdrop-blur-lg bg-white/10 border-b border-white/10">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">
        <Link 
          href="/" 
          className="text-white font-bold text-xl hover:text-white/80 transition-colors"
        >
          大亮 Todo
        </Link>
        
        <div className="flex gap-2">
          {!isLoading && (
            user ? (
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 backdrop-blur-lg hover:bg-white/20 transition-colors duration-200 text-white text-sm font-medium border border-white/20"
              >
                <LogOut className="w-4 h-4" />
                退出登录
              </button>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="px-4 py-2 rounded-lg bg-white/10 backdrop-blur-lg hover:bg-white/20 transition-colors duration-200 text-white text-sm font-medium border border-white/20"
                >
                  登录
                </Link>
                <Link
                  href="/auth/sign-up"
                  className="px-4 py-2 rounded-lg bg-white/10 backdrop-blur-lg hover:bg-white/20 transition-colors duration-200 text-white text-sm font-medium border border-white/20"
                >
                  注册
                </Link>
              </>
            )
          )}
        </div>
      </div>
    </header>
  );
}

