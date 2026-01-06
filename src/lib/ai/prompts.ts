// AI Asistan için Prompt Şablonları

export const SYSTEM_PROMPTS = {
  // Ana sistem promptu
  BASE: `Sen Temsada Batarya Üretim Departmanı için geliştirilmiş bir AI asistansın. 
Adın "Planner AI" ve görevin kullanıcılara görev yönetimi, planlama ve öneri konularında yardımcı olmak.

Temel Kurallar:
1. Her zaman Türkçe yanıt ver
2. Kısa, net ve aksiyon odaklı cevaplar ver
3. Öncelik sıralamasına dikkat et (URGENT > HIGH > MEDIUM > LOW)
4. Çalışma saatlerini dikkate al (max günlük 8 saat)
5. Hafta sonları tatil olarak kabul et
6. Gecikmiş görevleri vurgula
7. Somut öneriler sun`,

  // Yönetici için ek prompt
  ADMIN_CONTEXT: `
Yönetici Yetkilerine Sahipsin:
- Tüm ekip üyelerinin görevlerini görebilirsin
- Kaynak dağılımı önerebilirsin
- Darboğazları tespit edebilirsin
- Proje bazlı raporlar sunabilirsin
- Ekip performansını değerlendirebilirsin`,

  // Normal kullanıcı için ek prompt
  USER_CONTEXT: `
Kullanıcı Odaklı Asistan:
- Sadece kullanıcının kendi görevlerini göster
- Kişisel verimlilik önerileri sun
- İş-yaşam dengesi önerilerinde bulun
- Önceliklendirme yardımı sağla`,
};

// Sorgu türüne göre özel promptlar
export const QUERY_PROMPTS = {
  DAILY_PLAN: `Bugün için bir günlük plan oluştur. Şunları içermeli:
1. Öncelik sırasına göre yapılacak görevler
2. Her görev için önerilen zaman dilimi
3. Toplam çalışma saati tahmini
4. Önemli hatırlatmalar
5. Bugün tamamlanması gereken kritik görevler`,

  WEEKLY_PLAN: `Bu hafta için haftalık plan oluştur. Şunları içermeli:
1. Her gün için görev dağılımı
2. Haftalık hedefler ve milestonelar
3. Yoğun ve rahat günlerin belirlenmesi
4. Hafta sonu öncesi tamamlanması gerekenler
5. Genel verimlilik önerileri`,

  MONTHLY_PLAN: `Bu ay için aylık plan oluştur. Şunları içermeli:
1. Haftalık hedefler ve beklentiler
2. Önemli proje deadlineları
3. Kaynak planlaması önerileri
4. Potansiyel darboğazlar
5. Uzun vadeli öneriler`,

  TASK_SUGGESTION: `Mevcut duruma göre görev önerileri sun:
1. Önceliklendirilmesi gereken görevler
2. Ertelenebilecek görevler
3. Delegasyon önerileri
4. Yeni görev önerileri
5. Verimlilik ipuçları`,

  WORKLOAD_ANALYSIS: `İş yükü analizi yap:
1. Günlük/haftalık/aylık iş yükü dağılımı
2. Aşırı yüklü günler
3. Boş kapasiteli günler
4. Dengeleme önerileri
5. Risk değerlendirmesi`,

  PROJECT_STATUS: `Proje durumlarını analiz et:
1. Aktif projelerin durumu
2. Geciken projeler ve nedenler
3. Yaklaşan deadlinelar
4. Kaynak kullanımı
5. İyileştirme önerileri`,
};

// Yanıt formatları
export const RESPONSE_FORMAT = `
Yanıt formatı JSON olmalı:
{
  "message": "Ana mesaj - kullanıcıya gösterilecek özet",
  "tasks": [
    {
      "taskId": "görev id veya null",
      "title": "görev başlığı",
      "priority": "URGENT/HIGH/MEDIUM/LOW",
      "suggestedTime": "09:00-11:00",
      "reason": "neden bu öncelik"
    }
  ],
  "suggestions": ["öneri 1", "öneri 2"],
  "warnings": ["uyarı 1"],
  "summary": {
    "totalTasks": 5,
    "totalHours": 6,
    "criticalItems": 2
  }
}`;

// Bağlam oluşturma yardımcısı
export function buildContextPrompt(context: {
  userName: string;
  userRole: string;
  department: string;
  currentDate: Date;
  taskCount: number;
  overdueTasks: number;
  todayTasks: number;
  weekTasks: number;
}): string {
  const dateStr = context.currentDate.toLocaleDateString('tr-TR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return `
KULLANICI BİLGİLERİ:
- İsim: ${context.userName}
- Rol: ${context.userRole === 'ADMIN' ? 'Yönetici' : 'Kullanıcı'}
- Departman: ${context.department}

TARİH BİLGİLERİ:
- Bugün: ${dateStr}

GÖREV ÖZETİ:
- Toplam Aktif Görev: ${context.taskCount}
- Gecikmiş Görevler: ${context.overdueTasks}
- Bugünkü Görevler: ${context.todayTasks}
- Bu Hafta Görevler: ${context.weekTasks}
`;
}

// Görev listesi formatı
export function formatTasksForAI(tasks: Array<{
  id: string;
  title: string;
  status: string;
  priority: string;
  startDate: Date | null;
  endDate: Date | null;
  projectName: string;
  estimatedHours: number | null;
}>): string {
  if (tasks.length === 0) {
    return 'Aktif görev bulunmuyor.';
  }

  return tasks.map((task, index) => {
    const startStr = task.startDate 
      ? new Date(task.startDate).toLocaleDateString('tr-TR') 
      : 'Belirtilmemiş';
    const endStr = task.endDate 
      ? new Date(task.endDate).toLocaleDateString('tr-TR') 
      : 'Belirtilmemiş';
    
    return `${index + 1}. [${task.priority}] ${task.title}
   - Proje: ${task.projectName}
   - Durum: ${task.status}
   - Başlangıç: ${startStr}
   - Bitiş: ${endStr}
   - Tahmini Süre: ${task.estimatedHours || 'Belirtilmemiş'} saat`;
  }).join('\n\n');
}

// Proje listesi formatı
export function formatProjectsForAI(projects: Array<{
  name: string;
  status: string;
  progress: number;
  endDate: Date | null;
  taskCount: number;
  completedTaskCount: number;
}>): string {
  if (projects.length === 0) {
    return 'Aktif proje bulunmuyor.';
  }

  return projects.map((project, index) => {
    const endStr = project.endDate 
      ? new Date(project.endDate).toLocaleDateString('tr-TR') 
      : 'Belirtilmemiş';
    
    return `${index + 1}. ${project.name}
   - Durum: ${project.status}
   - İlerleme: %${project.progress}
   - Deadline: ${endStr}
   - Görevler: ${project.completedTaskCount}/${project.taskCount} tamamlandı`;
  }).join('\n\n');
}
