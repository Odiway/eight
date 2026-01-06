// AI Asistan için Tip Tanımlamaları

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
}

export interface AIContext {
  userId: string;
  userRole: 'ADMIN' | 'USER';
  userName: string;
  department: string;
  currentDate: Date;
  userTasks: TaskSummary[];
  userProjects: ProjectSummary[];
  teamMembers?: TeamMemberSummary[];
  workloadData?: WorkloadSummary;
}

export interface TaskSummary {
  id: string;
  title: string;
  status: string;
  priority: string;
  startDate: Date | null;
  endDate: Date | null;
  projectName: string;
  estimatedHours: number | null;
  isOverdue: boolean;
}

export interface ProjectSummary {
  id: string;
  name: string;
  status: string;
  progress: number;
  startDate: Date | null;
  endDate: Date | null;
  taskCount: number;
  completedTaskCount: number;
}

export interface TeamMemberSummary {
  id: string;
  name: string;
  department: string;
  activeTaskCount: number;
  workloadPercent: number;
}

export interface WorkloadSummary {
  todayHours: number;
  weekHours: number;
  monthHours: number;
  maxDailyHours: number;
  overloadedDays: Date[];
}

export interface DailyPlan {
  date: Date;
  tasks: PlannedTask[];
  totalHours: number;
  suggestions: string[];
}

export interface WeeklyPlan {
  weekStart: Date;
  weekEnd: Date;
  days: DailyPlan[];
  overallSuggestions: string[];
}

export interface MonthlyPlan {
  month: number;
  year: number;
  weeks: WeeklyPlan[];
  milestones: Milestone[];
  recommendations: string[];
}

export interface PlannedTask {
  taskId: string;
  title: string;
  projectName: string;
  priority: string;
  estimatedHours: number;
  suggestedTimeSlot: string;
  reason: string;
}

export interface Milestone {
  date: Date;
  description: string;
  relatedProjectId: string;
  importance: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface AIResponse {
  message: string;
  dailyPlan?: DailyPlan;
  weeklyPlan?: WeeklyPlan;
  monthlyPlan?: MonthlyPlan;
  suggestions?: string[];
  warnings?: string[];
  actionItems?: ActionItem[];
}

export interface ActionItem {
  type: 'CREATE_TASK' | 'UPDATE_TASK' | 'REMINDER' | 'SUGGESTION';
  description: string;
  taskId?: string;
  data?: Record<string, unknown>;
}

export type AIQueryType = 
  | 'DAILY_PLAN'
  | 'WEEKLY_PLAN'
  | 'MONTHLY_PLAN'
  | 'TASK_SUGGESTION'
  | 'WORKLOAD_ANALYSIS'
  | 'PROJECT_STATUS'
  | 'GENERAL_QUESTION';
