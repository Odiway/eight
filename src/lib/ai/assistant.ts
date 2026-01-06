// AI Asistan Servisi - Ana Dosya
import { prisma } from '@/lib/prisma';
import { 
  AIContext, 
  AIResponse, 
  AIQueryType, 
  DailyPlan, 
  WeeklyPlan,
  MonthlyPlan,
  PlannedTask,
  TaskSummary,
  ProjectSummary 
} from './types';
import { 
  SYSTEM_PROMPTS, 
  QUERY_PROMPTS, 
  buildContextPrompt,
  formatTasksForAI,
  formatProjectsForAI 
} from './prompts';

// OpenAI veya alternatif LLM için yapılandırma
const AI_CONFIG = {
  provider: process.env.AI_PROVIDER || 'openai', // 'openai', 'anthropic', 'local'
  apiKey: process.env.OPENAI_API_KEY || process.env.AI_API_KEY,
  model: process.env.AI_MODEL || 'gpt-4-turbo-preview',
  maxTokens: 2000,
  temperature: 0.7,
};

export class AIAssistantService {
  private userId: string;
  private userRole: 'ADMIN' | 'USER';
  private context: AIContext | null = null;

  constructor(userId: string, userRole: 'ADMIN' | 'USER') {
    this.userId = userId;
    this.userRole = userRole;
  }

  // Kullanıcı bağlamını yükle
  async loadContext(): Promise<AIContext> {
    const user = await prisma.user.findUnique({
      where: { id: this.userId },
      include: {
        assignedTasks: {
          where: {
            status: { not: 'COMPLETED' }
          },
          include: {
            project: true
          },
          orderBy: [
            { priority: 'desc' },
            { endDate: 'asc' }
          ]
        },
        projects: {
          include: {
            project: {
              include: {
                tasks: true
              }
            }
          }
        },
        taskAssignments: {
          include: {
            task: {
              include: {
                project: true
              }
            }
          }
        }
      }
    });

    if (!user) {
      throw new Error('Kullanıcı bulunamadı');
    }

    const now = new Date();

    // Görevleri hazırla (hem assignedTasks hem taskAssignments)
    const allTasks = [
      ...user.assignedTasks,
      ...user.taskAssignments.map(ta => ta.task)
    ];

    // Tekrarları kaldır
    const uniqueTasks = Array.from(
      new Map(allTasks.map(t => [t.id, t])).values()
    );

    const userTasks: TaskSummary[] = uniqueTasks.map(task => ({
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      startDate: task.startDate,
      endDate: task.endDate,
      projectName: task.project.name,
      estimatedHours: task.estimatedHours,
      isOverdue: task.endDate ? new Date(task.endDate) < now && task.status !== 'COMPLETED' : false
    }));

    const userProjects: ProjectSummary[] = user.projects.map(pm => {
      const project = pm.project;
      const completedTasks = project.tasks.filter(t => t.status === 'COMPLETED').length;
      const totalTasks = project.tasks.length;
      const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        id: project.id,
        name: project.name,
        status: project.status,
        progress,
        startDate: project.startDate,
        endDate: project.endDate,
        taskCount: totalTasks,
        completedTaskCount: completedTasks
      };
    });

    this.context = {
      userId: user.id,
      userRole: this.userRole,
      userName: user.name,
      department: user.department,
      currentDate: now,
      userTasks,
      userProjects
    };

    // Admin için ek bağlam
    if (this.userRole === 'ADMIN') {
      const teamMembers = await prisma.user.findMany({
        where: { isActive: true },
        include: {
          assignedTasks: {
            where: { status: { not: 'COMPLETED' } }
          }
        }
      });

      this.context.teamMembers = teamMembers.map(member => ({
        id: member.id,
        name: member.name,
        department: member.department,
        activeTaskCount: member.assignedTasks.length,
        workloadPercent: Math.min(100, member.assignedTasks.length * 15) // Basit hesaplama
      }));
    }

    return this.context;
  }

  // Ana sorgulama metodu
  async query(userMessage: string, queryType?: AIQueryType): Promise<AIResponse> {
    if (!this.context) {
      await this.loadContext();
    }

    // Sorgu türünü tespit et
    const detectedType = queryType || this.detectQueryType(userMessage);

    // LLM kullanılabilir mi kontrol et
    if (AI_CONFIG.apiKey) {
      return await this.queryWithLLM(userMessage, detectedType);
    }

    // LLM yoksa yerel algoritma kullan
    return await this.queryWithLocalAlgorithm(userMessage, detectedType);
  }

  // Sorgu türünü tespit et
  private detectQueryType(message: string): AIQueryType {
    const lowerMessage = message.toLowerCase();

    if (lowerMessage.includes('bugün') || lowerMessage.includes('günlük')) {
      return 'DAILY_PLAN';
    }
    if (lowerMessage.includes('hafta') || lowerMessage.includes('haftalık')) {
      return 'WEEKLY_PLAN';
    }
    if (lowerMessage.includes('ay') || lowerMessage.includes('aylık')) {
      return 'MONTHLY_PLAN';
    }
    if (lowerMessage.includes('iş yükü') || lowerMessage.includes('workload') || lowerMessage.includes('yoğunluk')) {
      return 'WORKLOAD_ANALYSIS';
    }
    if (lowerMessage.includes('proje') && (lowerMessage.includes('durum') || lowerMessage.includes('status'))) {
      return 'PROJECT_STATUS';
    }
    if (lowerMessage.includes('öneri') || lowerMessage.includes('ne yapmalı') || lowerMessage.includes('tavsiye')) {
      return 'TASK_SUGGESTION';
    }

    return 'GENERAL_QUESTION';
  }

  // LLM ile sorgula (OpenAI vb.)
  private async queryWithLLM(message: string, queryType: AIQueryType): Promise<AIResponse> {
    const systemPrompt = this.buildSystemPrompt(queryType);
    const contextPrompt = this.buildContextData();

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${AI_CONFIG.apiKey}`,
        },
        body: JSON.stringify({
          model: AI_CONFIG.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `${contextPrompt}\n\nKullanıcı Sorusu: ${message}` }
          ],
          max_tokens: AI_CONFIG.maxTokens,
          temperature: AI_CONFIG.temperature,
        }),
      });

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content || '';

      // JSON yanıtı parse etmeye çalış
      try {
        const parsed = JSON.parse(content);
        return this.formatLLMResponse(parsed, queryType);
      } catch {
        return {
          message: content,
          suggestions: this.generateBasicSuggestions()
        };
      }
    } catch (error) {
      console.error('LLM Error:', error);
      // Hata durumunda yerel algoritmaya geç
      return await this.queryWithLocalAlgorithm(message, queryType);
    }
  }

  // Yerel algoritma ile sorgula (LLM olmadan)
  private async queryWithLocalAlgorithm(message: string, queryType: AIQueryType): Promise<AIResponse> {
    switch (queryType) {
      case 'DAILY_PLAN':
        return this.generateDailyPlan();
      case 'WEEKLY_PLAN':
        return this.generateWeeklyPlan();
      case 'MONTHLY_PLAN':
        return this.generateMonthlyPlan();
      case 'WORKLOAD_ANALYSIS':
        return this.analyzeWorkload();
      case 'PROJECT_STATUS':
        return this.getProjectStatus();
      case 'TASK_SUGGESTION':
        return this.generateTaskSuggestions();
      default:
        return this.generateGeneralResponse(message);
    }
  }

  // Günlük plan oluştur
  private generateDailyPlan(): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const todayEnd = new Date(todayStart);
    todayEnd.setDate(todayEnd.getDate() + 1);

    // Bugünkü görevleri filtrele
    const todayTasks = this.context.userTasks.filter(task => {
      if (task.endDate) {
        const taskEnd = new Date(task.endDate);
        return taskEnd >= todayStart && taskEnd < todayEnd;
      }
      return false;
    });

    // Gecikmiş görevler
    const overdueTasks = this.context.userTasks.filter(task => task.isOverdue);

    // Önceliğe göre sırala
    const priorityOrder = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    const sortedTasks = [...overdueTasks, ...todayTasks].sort((a, b) => 
      (priorityOrder[b.priority as keyof typeof priorityOrder] || 0) - 
      (priorityOrder[a.priority as keyof typeof priorityOrder] || 0)
    );

    // Planlı görevler oluştur
    let currentHour = 9;
    const plannedTasks: PlannedTask[] = sortedTasks.slice(0, 8).map(task => {
      const hours = task.estimatedHours || 2;
      const suggestedTime = `${currentHour.toString().padStart(2, '0')}:00 - ${(currentHour + hours).toString().padStart(2, '0')}:00`;
      currentHour += hours;

      return {
        taskId: task.id,
        title: task.title,
        projectName: task.projectName,
        priority: task.priority,
        estimatedHours: hours,
        suggestedTimeSlot: suggestedTime,
        reason: task.isOverdue ? 'GECİKMİŞ - Öncelikli' : `${task.priority} öncelikli`
      };
    });

    const totalHours = plannedTasks.reduce((sum, t) => sum + t.estimatedHours, 0);

    const dailyPlan: DailyPlan = {
      date: today,
      tasks: plannedTasks,
      totalHours,
      suggestions: this.generateDailySuggestions(plannedTasks, overdueTasks.length)
    };

    const message = this.formatDailyPlanMessage(dailyPlan, overdueTasks.length);

    return {
      message,
      dailyPlan,
      suggestions: dailyPlan.suggestions,
      warnings: overdueTasks.length > 0 
        ? [`⚠️ ${overdueTasks.length} gecikmiş göreviniz var!`] 
        : undefined
    };
  }

  // Haftalık plan oluştur
  private generateWeeklyPlan(): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    const today = new Date();
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - today.getDay() + 1); // Pazartesi

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    const days: DailyPlan[] = [];
    const currentDate = new Date(weekStart);

    for (let i = 0; i < 5; i++) { // Sadece hafta içi
      const dayTasks = this.context.userTasks.filter(task => {
        if (task.endDate) {
          const taskEnd = new Date(task.endDate);
          return taskEnd.toDateString() === currentDate.toDateString();
        }
        return false;
      });

      const plannedTasks: PlannedTask[] = dayTasks.map(task => ({
        taskId: task.id,
        title: task.title,
        projectName: task.projectName,
        priority: task.priority,
        estimatedHours: task.estimatedHours || 2,
        suggestedTimeSlot: '09:00 - 17:00',
        reason: task.priority
      }));

      days.push({
        date: new Date(currentDate),
        tasks: plannedTasks,
        totalHours: plannedTasks.reduce((sum, t) => sum + t.estimatedHours, 0),
        suggestions: []
      });

      currentDate.setDate(currentDate.getDate() + 1);
    }

    const weeklyPlan: WeeklyPlan = {
      weekStart,
      weekEnd,
      days,
      overallSuggestions: this.generateWeeklySuggestions(days)
    };

    const message = this.formatWeeklyPlanMessage(weeklyPlan);

    return {
      message,
      weeklyPlan,
      suggestions: weeklyPlan.overallSuggestions
    };
  }

  // Aylık plan oluştur
  private generateMonthlyPlan(): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    const today = new Date();
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);

    // Projelerden milestoneları çıkar
    const milestones = this.context.userProjects
      .filter(p => p.endDate)
      .map(p => ({
        date: new Date(p.endDate!),
        description: `${p.name} proje deadline'ı`,
        relatedProjectId: p.id,
        importance: 'HIGH' as const
      }))
      .filter(m => m.date >= monthStart && m.date <= monthEnd);

    const recommendations = [
      `Bu ay ${this.context.userTasks.length} aktif göreviniz var.`,
      `${this.context.userProjects.length} projede yer alıyorsunuz.`,
      ...this.generateMonthlyRecommendations()
    ];

    const monthlyPlan: MonthlyPlan = {
      month: today.getMonth() + 1,
      year: today.getFullYear(),
      weeks: [],
      milestones,
      recommendations
    };

    const message = this.formatMonthlyPlanMessage(monthlyPlan);

    return {
      message,
      monthlyPlan,
      suggestions: recommendations
    };
  }

  // İş yükü analizi
  private analyzeWorkload(): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    const totalTasks = this.context.userTasks.length;
    const overdueTasks = this.context.userTasks.filter(t => t.isOverdue).length;
    const urgentTasks = this.context.userTasks.filter(t => t.priority === 'URGENT').length;
    const highTasks = this.context.userTasks.filter(t => t.priority === 'HIGH').length;

    const workloadPercent = Math.min(100, totalTasks * 12);
    const status = workloadPercent > 80 ? 'YÜKSEK' : workloadPercent > 50 ? 'NORMAL' : 'DÜŞÜK';

    const message = `
📊 **İş Yükü Analizi**

**Genel Durum:** ${status} (${workloadPercent}%)

**Görev Dağılımı:**
- 🔴 Acil: ${urgentTasks}
- 🟠 Yüksek: ${highTasks}
- 🟡 Orta: ${this.context.userTasks.filter(t => t.priority === 'MEDIUM').length}
- 🟢 Düşük: ${this.context.userTasks.filter(t => t.priority === 'LOW').length}

**Dikkat Edilmesi Gerekenler:**
${overdueTasks > 0 ? `⚠️ ${overdueTasks} gecikmiş görev var!` : '✅ Gecikmiş görev yok.'}
${urgentTasks > 0 ? `🚨 ${urgentTasks} acil görev bekliyor!` : ''}

**Öneriler:**
${this.generateWorkloadSuggestions(workloadPercent, overdueTasks)}
    `.trim();

    return {
      message,
      suggestions: this.generateWorkloadSuggestions(workloadPercent, overdueTasks).split('\n'),
      warnings: overdueTasks > 0 ? [`${overdueTasks} görev gecikmiş durumda`] : undefined
    };
  }

  // Proje durumu
  private getProjectStatus(): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    if (this.context.userProjects.length === 0) {
      return { message: 'Henüz hiçbir projeye dahil değilsiniz.' };
    }

    const projectSummaries = this.context.userProjects.map(p => {
      const statusEmoji = {
        'PLANNING': '📋',
        'IN_PROGRESS': '🔄',
        'REVIEW': '👀',
        'COMPLETED': '✅',
        'ON_HOLD': '⏸️'
      }[p.status] || '📁';

      return `${statusEmoji} **${p.name}**
   - Durum: ${p.status}
   - İlerleme: %${p.progress}
   - Görevler: ${p.completedTaskCount}/${p.taskCount}
   - Deadline: ${p.endDate ? new Date(p.endDate).toLocaleDateString('tr-TR') : 'Belirtilmemiş'}`;
    }).join('\n\n');

    const message = `
📁 **Proje Durumları**

${projectSummaries}

**Özet:**
- Toplam Proje: ${this.context.userProjects.length}
- Tamamlanan: ${this.context.userProjects.filter(p => p.status === 'COMPLETED').length}
- Devam Eden: ${this.context.userProjects.filter(p => p.status === 'IN_PROGRESS').length}
    `.trim();

    return {
      message,
      suggestions: this.generateProjectSuggestions()
    };
  }

  // Görev önerileri
  private generateTaskSuggestions(): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    const suggestions: string[] = [];
    const overdueTasks = this.context.userTasks.filter(t => t.isOverdue);
    const urgentTasks = this.context.userTasks.filter(t => t.priority === 'URGENT');

    if (overdueTasks.length > 0) {
      suggestions.push(`🚨 Öncelikle ${overdueTasks.length} gecikmiş görevi tamamlayın.`);
      overdueTasks.slice(0, 3).forEach(t => {
        suggestions.push(`   → "${t.title}" (${t.projectName})`);
      });
    }

    if (urgentTasks.length > 0) {
      suggestions.push(`⚡ ${urgentTasks.length} acil göreviniz var:`);
      urgentTasks.slice(0, 3).forEach(t => {
        suggestions.push(`   → "${t.title}"`);
      });
    }

    // Bugün bitirilmesi gerekenler
    const today = new Date();
    const todayTasks = this.context.userTasks.filter(t => 
      t.endDate && new Date(t.endDate).toDateString() === today.toDateString()
    );

    if (todayTasks.length > 0) {
      suggestions.push(`📅 Bugün tamamlanması gereken ${todayTasks.length} görev:`);
      todayTasks.forEach(t => {
        suggestions.push(`   → "${t.title}"`);
      });
    }

    if (suggestions.length === 0) {
      suggestions.push('✅ Harika! Acil veya gecikmiş göreviniz yok.');
      suggestions.push('💡 Orta öncelikli görevlere odaklanabilirsiniz.');
    }

    const message = `
💡 **Görev Önerileri**

${suggestions.join('\n')}

**Verimlilik İpuçları:**
- Sabah saatlerinde zor görevlere odaklanın
- 25 dakikalık çalışma bloklarıyla ilerleyin (Pomodoro)
- Her 2 saatte bir 10 dakika mola verin
    `.trim();

    return {
      message,
      suggestions
    };
  }

  // Genel yanıt
  private generateGeneralResponse(message: string): AIResponse {
    if (!this.context) {
      return { message: 'Bağlam yüklenemedi.' };
    }

    return {
      message: `
Merhaba ${this.context.userName}! 👋

Size şu konularda yardımcı olabilirim:

📅 **"Bugün ne yapmalıyım?"** - Günlük plan oluşturur
📆 **"Haftalık planım"** - Haftalık görev dağılımı
📊 **"İş yükümü analiz et"** - Yoğunluk değerlendirmesi
📁 **"Proje durumları"** - Proje özetleri
💡 **"Öneri ver"** - Görev önerileri

**Hızlı Özet:**
- Aktif Görevler: ${this.context.userTasks.length}
- Gecikmiş: ${this.context.userTasks.filter(t => t.isOverdue).length}
- Projeler: ${this.context.userProjects.length}

Nasıl yardımcı olabilirim?
      `.trim(),
      suggestions: [
        'Bugünkü görevlerimi göster',
        'Bu haftanın planını oluştur',
        'İş yükümü analiz et'
      ]
    };
  }

  // Yardımcı metodlar
  private buildSystemPrompt(queryType: AIQueryType): string {
    let prompt = SYSTEM_PROMPTS.BASE;
    
    if (this.userRole === 'ADMIN') {
      prompt += SYSTEM_PROMPTS.ADMIN_CONTEXT;
    } else {
      prompt += SYSTEM_PROMPTS.USER_CONTEXT;
    }

    const queryPrompt = QUERY_PROMPTS[queryType as keyof typeof QUERY_PROMPTS];
    if (queryPrompt) {
      prompt += `\n\nGÖREV: ${queryPrompt}`;
    }

    return prompt;
  }

  private buildContextData(): string {
    if (!this.context) return '';

    const contextPrompt = buildContextPrompt({
      userName: this.context.userName,
      userRole: this.context.userRole,
      department: this.context.department,
      currentDate: this.context.currentDate,
      taskCount: this.context.userTasks.length,
      overdueTasks: this.context.userTasks.filter(t => t.isOverdue).length,
      todayTasks: this.context.userTasks.filter(t => 
        t.endDate && new Date(t.endDate).toDateString() === new Date().toDateString()
      ).length,
      weekTasks: this.context.userTasks.length
    });

    const tasksFormatted = formatTasksForAI(this.context.userTasks);
    const projectsFormatted = formatProjectsForAI(this.context.userProjects);

    return `${contextPrompt}\n\nGÖREVLER:\n${tasksFormatted}\n\nPROJELER:\n${projectsFormatted}`;
  }

  private formatLLMResponse(parsed: Record<string, unknown>, queryType: AIQueryType): AIResponse {
    return {
      message: (parsed.message as string) || 'İşlem tamamlandı.',
      suggestions: (parsed.suggestions as string[]) || [],
      warnings: (parsed.warnings as string[]) || []
    };
  }

  private formatDailyPlanMessage(plan: DailyPlan, overdueCount: number): string {
    const dateStr = plan.date.toLocaleDateString('tr-TR', { 
      weekday: 'long', 
      day: 'numeric', 
      month: 'long' 
    });

    let message = `📅 **${dateStr} - Günlük Planınız**\n\n`;

    if (overdueCount > 0) {
      message += `⚠️ **Dikkat:** ${overdueCount} gecikmiş göreviniz var!\n\n`;
    }

    if (plan.tasks.length === 0) {
      message += '✨ Bugün planlanmış göreviniz yok. Dinlenebilir veya ileri tarihteki görevlere başlayabilirsiniz.\n';
    } else {
      message += '**Görevler:**\n\n';
      plan.tasks.forEach((task, index) => {
        const priorityEmoji = { URGENT: '🔴', HIGH: '🟠', MEDIUM: '🟡', LOW: '🟢' }[task.priority] || '⚪';
        message += `${index + 1}. ${priorityEmoji} **${task.title}**\n`;
        message += `   📁 ${task.projectName}\n`;
        message += `   ⏰ ${task.suggestedTimeSlot} (${task.estimatedHours} saat)\n`;
        message += `   💡 ${task.reason}\n\n`;
      });

      message += `\n📊 **Toplam:** ${plan.totalHours} saat (${plan.tasks.length} görev)\n`;
    }

    if (plan.suggestions.length > 0) {
      message += '\n**💡 Öneriler:**\n';
      plan.suggestions.forEach(s => {
        message += `- ${s}\n`;
      });
    }

    return message;
  }

  private formatWeeklyPlanMessage(plan: WeeklyPlan): string {
    const startStr = plan.weekStart.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
    const endStr = plan.weekEnd.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });

    let message = `📆 **Haftalık Plan (${startStr} - ${endStr})**\n\n`;

    const dayNames = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'];
    
    plan.days.forEach((day, index) => {
      const dayEmoji = day.tasks.length > 3 ? '🔥' : day.tasks.length > 0 ? '📌' : '🌿';
      message += `${dayEmoji} **${dayNames[index]}:** ${day.tasks.length} görev (${day.totalHours} saat)\n`;
    });

    const totalTasks = plan.days.reduce((sum, d) => sum + d.tasks.length, 0);
    const totalHours = plan.days.reduce((sum, d) => sum + d.totalHours, 0);

    message += `\n📊 **Haftalık Toplam:** ${totalTasks} görev, ${totalHours} saat\n`;

    if (plan.overallSuggestions.length > 0) {
      message += '\n**💡 Öneriler:**\n';
      plan.overallSuggestions.forEach(s => {
        message += `- ${s}\n`;
      });
    }

    return message;
  }

  private formatMonthlyPlanMessage(plan: MonthlyPlan): string {
    const monthNames = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 
                        'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    
    let message = `📆 **${monthNames[plan.month - 1]} ${plan.year} Aylık Plan**\n\n`;

    if (plan.milestones.length > 0) {
      message += '**🎯 Önemli Tarihler:**\n';
      plan.milestones.forEach(m => {
        const dateStr = m.date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
        message += `- ${dateStr}: ${m.description}\n`;
      });
      message += '\n';
    }

    if (plan.recommendations.length > 0) {
      message += '**💡 Öneriler:**\n';
      plan.recommendations.forEach(r => {
        message += `- ${r}\n`;
      });
    }

    return message;
  }

  private generateDailySuggestions(tasks: PlannedTask[], overdueCount: number): string[] {
    const suggestions: string[] = [];

    if (overdueCount > 0) {
      suggestions.push('Gecikmiş görevlere öncelik verin');
    }

    const totalHours = tasks.reduce((sum, t) => sum + t.estimatedHours, 0);
    if (totalHours > 8) {
      suggestions.push('Bugün yoğun bir gün - bazı görevleri yarına erteleyebilirsiniz');
    } else if (totalHours < 4) {
      suggestions.push('Bugün rahat bir gün - yarınki görevlere erken başlayabilirsiniz');
    }

    suggestions.push('Her 2 saatte bir 10 dakika mola verin');
    
    return suggestions;
  }

  private generateWeeklySuggestions(days: DailyPlan[]): string[] {
    const suggestions: string[] = [];
    const busiestDay = days.reduce((max, day) => 
      day.totalHours > max.totalHours ? day : max, days[0]);

    if (busiestDay.totalHours > 8) {
      const dayName = busiestDay.date.toLocaleDateString('tr-TR', { weekday: 'long' });
      suggestions.push(`${dayName} günü yoğun - bazı görevleri dağıtmayı düşünün`);
    }

    const totalWeekHours = days.reduce((sum, d) => sum + d.totalHours, 0);
    if (totalWeekHours > 40) {
      suggestions.push('Bu hafta 40 saatten fazla iş planlanmış - dikkatli olun');
    }

    suggestions.push('Cuma günü haftalık özet yapın');

    return suggestions;
  }

  private generateMonthlyRecommendations(): string[] {
    const recommendations: string[] = [];

    if (this.context) {
      const overdueCount = this.context.userTasks.filter(t => t.isOverdue).length;
      if (overdueCount > 0) {
        recommendations.push(`${overdueCount} gecikmiş görevi bu ay içinde temizleyin`);
      }

      const lowProgressProjects = this.context.userProjects.filter(p => p.progress < 30);
      if (lowProgressProjects.length > 0) {
        recommendations.push(`${lowProgressProjects.length} projede ilerleme %30'un altında`);
      }
    }

    recommendations.push('Ay sonunda performans değerlendirmesi yapın');

    return recommendations;
  }

  private generateWorkloadSuggestions(percent: number, overdue: number): string {
    const suggestions: string[] = [];

    if (percent > 80) {
      suggestions.push('- İş yükünüz çok yüksek, bazı görevleri delegte etmeyi düşünün');
      suggestions.push('- Düşük öncelikli görevleri erteleyin');
    } else if (percent > 50) {
      suggestions.push('- İş yükünüz normal seviyede');
      suggestions.push('- Önceliklendirmeye dikkat edin');
    } else {
      suggestions.push('- İş yükünüz düşük, yeni görevler alabilirsiniz');
      suggestions.push('- Gelişim için eğitim zamanı ayırın');
    }

    if (overdue > 0) {
      suggestions.push(`- ${overdue} gecikmiş görevi acilen tamamlayın`);
    }

    return suggestions.join('\n');
  }

  private generateProjectSuggestions(): string[] {
    const suggestions: string[] = [];

    if (this.context) {
      const inProgressProjects = this.context.userProjects.filter(
        p => p.status === 'IN_PROGRESS'
      );

      inProgressProjects.forEach(p => {
        if (p.progress < 50 && p.endDate) {
          const daysLeft = Math.ceil(
            (new Date(p.endDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
          );
          if (daysLeft < 14) {
            suggestions.push(`"${p.name}" projesi riskli - %${p.progress} ilerleme, ${daysLeft} gün kaldı`);
          }
        }
      });
    }

    if (suggestions.length === 0) {
      suggestions.push('Projeleriniz yolunda görünüyor');
    }

    return suggestions;
  }

  private generateBasicSuggestions(): string[] {
    return [
      'Günlük planınızı kontrol edin',
      'Gecikmiş görevlere öncelik verin',
      'İş yükünüzü dengeleyin'
    ];
  }
}

// Factory fonksiyonu
export async function createAIAssistant(userId: string, userRole: 'ADMIN' | 'USER'): Promise<AIAssistantService> {
  const assistant = new AIAssistantService(userId, userRole);
  await assistant.loadContext();
  return assistant;
}
