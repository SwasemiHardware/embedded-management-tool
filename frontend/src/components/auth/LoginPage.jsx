import { useState } from "react";
import { Lock, User, ArrowRight, Eye, EyeOff, Briefcase } from "lucide-react";
import { motion } from "framer-motion";
import loginRightPage from "../../assets/login_bg.png";
import { useLogin } from "../../hooks/auth/useLogin";
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const LoginPage = () => {
  const [loginData, setLoginData] = useState({ username: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const { mutate: login, isPending, error, isError } = useLogin();

  const handleLogin = (e) => {
    e.preventDefault();
    login({ username: loginData.username, password: loginData.password });
  };

  return (
    <div className="min-h-screen w-full flex bg-surface-base dark:bg-gray-900 font-sans selection:bg-accent/20 selection:text-accent">
      {/* --- LEFT SIDE: LOGIN FORM --- */}
      <div className="w-full lg:w-[40%] bg-surface-raised dark:bg-gray-800 flex flex-col justify-center items-center px-8 sm:px-12 lg:px-20 relative z-10 shadow-[4px_0_32px_-8px_rgba(15,23,42,0.12),0_0_0_1px_rgba(15,23,42,0.04)] dark:shadow-[4px_0_32px_-8px_rgba(0,0,0,0.3)]">
        <div className="w-full max-w-sm mx-auto flex flex-col justify-center">
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="mb-12"
          >
            <div className="flex items-center gap-4 mb-10">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-accent to-indigo-500 flex items-center justify-center text-white font-bold text-sm shadow-lg">
                EMT
              </div>
              <div>
                <div className="text-lg font-bold text-ink-primary dark:text-white leading-tight">Embedded Management Tool</div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.25em] text-ink-muted dark:text-gray-500">Management System</div>
              </div>
            </div>
            <h1 className="text-4xl font-bold text-ink-primary dark:text-white tracking-tight mb-4">Welcome Back</h1>
            <p className="text-ink-secondary dark:text-gray-400 text-lg leading-relaxed">
              Access the <span className="text-accent font-semibold italic">Embedded Management System</span> to monitor and manage your core operations.
            </p>
          </motion.div>

          <motion.form 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            onSubmit={handleLogin} 
            className="space-y-6 w-full"
          >
            <div className="space-y-2 group">
              <label className="text-xs font-bold text-ink-muted dark:text-gray-500 uppercase tracking-wider flex items-center gap-2 group-focus-within:text-accent transition-colors">
                <User size={14} /> Employee ID / Username
              </label>
              <div className="relative group/input">
                <input 
                  type="text" 
                  value={loginData.username} 
                  onChange={(e) => setLoginData({ ...loginData, username: e.target.value })} 
                    className="w-full bg-overlay dark:bg-gray-700 border-2 border-border-light dark:border-gray-600 rounded-2xl px-5 py-3 text-ink-primary dark:text-white placeholder:text-ink-muted dark:placeholder:text-gray-500 focus:outline-none focus:border-accent focus:bg-surface-raised dark:focus:bg-gray-700 transition-all font-medium text-base shadow"
                  placeholder="Enter your unique ID" 
                  required 
                />
              </div>
            </div>

            <div className="space-y-2 group">
              <label className="text-xs font-bold text-ink-muted dark:text-gray-500 uppercase tracking-wider flex items-center gap-2 group-focus-within:text-accent transition-colors">
                <Lock size={14} /> Security Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={loginData.password}
                  onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                    className="w-full bg-overlay dark:bg-gray-700 border-2 border-border-light dark:border-gray-600 rounded-2xl pl-5 pr-14 py-3 text-ink-primary dark:text-white placeholder:text-ink-muted dark:placeholder:text-gray-500 focus:outline-none focus:border-accent focus:bg-surface-raised dark:focus:bg-gray-700 transition-all font-medium text-base shadow"
                  placeholder="••••••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted dark:text-gray-500 hover:text-ink-primary transition-colors focus:outline-none"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            {isError && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="p-4 rounded-2xl bg-red-50 text-red-600 text-sm font-semibold border border-red-100 flex items-center gap-2"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-red-600" />
                {error.message}
              </motion.div>
            )}

            <button 
              type="submit" 
              disabled={isPending} 
              className="w-full bg-ink-primary dark:bg-slate-700 text-white py-4 rounded-sm font-bold hover:bg-accent hover:shadow-2xl hover:shadow-accent/30 active:scale-[0.98] transition-all flex items-center justify-center gap-3 disabled:opacity-70 disabled:pointer-events-none group text-base"
            >
              {isPending ? (
                "Verifying Credentials..."
              ) : (
                <>Sign in to Console <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" /></>
              )}
            </button>
          </motion.form>

          <div className="mt-16 pt-8 border-t border-border-light dark:border-gray-700 flex flex-col gap-4">
            <div className="flex justify-between items-center text-xs text-ink-muted dark:text-gray-500 font-medium uppercase tracking-[0.2em]">
              <span>v1.0</span>
            </div>
          </div>
        </div>
      </div>

      {/* --- RIGHT SIDE: PREMIUM VISUAL --- */}
      <div className="hidden lg:flex lg:w-[60%] relative overflow-hidden bg-ink-primary group">
        <motion.div 
          initial={{ scale: 1.1, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
          className="absolute inset-0 z-0"
        >
          <img
            src={loginRightPage}
            alt="Corporate Environment"
            className="w-full h-full object-cover opacity-60 scale-100 group-hover:scale-105 transition-transform duration-[10s] ease-linear"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-slate-950 via-slate-900/60 to-transparent"></div>
          
          {/* Subtle Glass Pattern Overlay */}
          <div className="absolute inset-0 opacity-20 pointer-events-none [background-image:radial-gradient(#ffffff_0.5px,transparent_0.5px)] [background-size:20px_20px]" />
        </motion.div>

        <div className="relative z-10 w-full flex flex-col justify-end p-20">
          <motion.div 
            initial={{ opacity: 0, x: 100 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="max-w-xl"
          >
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 text-white shadow-2xl">
                <Briefcase size={24} />
              </div>
              <div className="h-6 w-[1px] bg-white/20" />
              <span className="text-sm font-bold text-white/90 uppercase tracking-[0.3em]">Management Software</span>
            </div>
            
            <h2 className="text-6xl font-light text-white leading-tight mb-8">
              Embedded. <br />
              <span className="font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-400">Management.</span><br />
              System.
            </h2>
            
            


          </motion.div>
        </div>

        {/* Decorative Light Leak */}
        <div className="absolute top-0 right-0 w-1/2 h-1/2 bg-blue-500/10 blur-[120px] rounded-full -translate-y-1/2 translate-x-1/2" />
        <div className="absolute bottom-0 left-0 w-1/3 h-1/3 bg-indigo-500/10 blur-[100px] rounded-full translate-y-1/2 -translate-x-1/2" />
      </div>
    </div>
  );
};

export default LoginPage;
