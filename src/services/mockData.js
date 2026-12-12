export const INITIAL_USERS = [];

export const INITIAL_CHECKLISTS = [];

export const INITIAL_TASKS = [];

export const INITIAL_EXTENSIONS = [];

export const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-ord-1',
    session_id: 'session-order-9042',
    status: 'draft',
    created_at: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    message: {
      title: 'New Order Received #ORD-9042',
      content: 'Purchase Order #ORD-9042 received from Shapoorji Pallonji for 500 Pcs Industrial Valves.\nTotal Value: ₹ 68,00,000.\nRequested Delivery Date: 25 Oct 2026.\nPayment terms: 50% Advance received.',
      sender: 'purchase@shapoorji.com',
      sender_email: 'purchase@shapoorji.com',
      type: 'order_received',
      is_read: false,
      metadata: {
        order_number: 'ORD-9042',
        customer_name: 'Shapoorji Pallonji',
        amount: '₹ 68,00,000',
        items_count: 500,
        status: 'Order Verification',
      },
    },
  },
  {
    id: 'notif-ord-2',
    session_id: 'session-po-881',
    status: 'sent',
    created_at: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    message: {
      title: 'Purchase Order #PO-2026-881 (Adani Infra)',
      content: 'Adani Infrastructure submitted formal Purchase Order for 200 Units Safety Gear & Equipment.\nTotal Value: ₹ 8,90,000.\nOrder confirmed and forwarded to Dispatch.',
      sender: 'procurement@adani.com',
      sender_email: 'procurement@adani.com',
      type: 'order_received',
      is_read: false,
      is_email_sent: true,
      metadata: {
        order_number: 'PO-2026-881',
        customer_name: 'Adani Infrastructure',
        amount: '₹ 8,90,000',
        items_count: 200,
        status: 'Dispatch Ready',
      },
    },
  },
  {
    id: 'notif-mail-1',
    session_id: 'session-mail-inq-1',
    status: 'unread',
    created_at: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    message: {
      title: 'Bulk Pricing Inquiry: Galvanized GI Pipes',
      content: 'Hello Processly Team,\n\nWe require an urgent quote for 1,200 meters of Class B 2-inch GI pipes along with test certificates.\nPlease confirm current lead time and bulk discount slab for delivery to Ahmedabad plant.\n\nRegards,\nVikram Mehta\nTata Engineering Ltd.',
      sender: 'vikram@tataengineering.com',
      sender_email: 'vikram@tataengineering.com',
      type: 'email',
      is_read: false,
      metadata: {
        company: 'Tata Engineering Ltd',
        priority: 'High',
      },
    },
  },
  {
    id: 'notif-mail-2',
    session_id: 'session-mail-deliv-2',
    status: 'read',
    created_at: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    message: {
      title: 'Delivery Schedule Update - Metro Corridor Project',
      content: 'Hi Team,\nPlease share the driver dispatch contact and E-Way Bill for consignment B-409 departing for Gurgaon depot.\n\nThanks,\nRajesh Sharma\nLarsen & Toubro',
      sender: 'rajesh.sharma@lnt.com',
      sender_email: 'rajesh.sharma@lnt.com',
      type: 'email',
      is_read: true,
    },
  },
  {
    id: 'notif-sent-1',
    session_id: 'session-mail-sent-1',
    status: 'sent',
    created_at: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
    message: {
      title: 'Sent Quotation: #QT-2026-501 (Reliance Retail Stores)',
      content: 'Dear Procurement Team,\n\nAs discussed, please find attached our official quotation #QT-2026-501 for commercial display racks and fixtures.\nValidity: 30 days.\n\nBest Regards,\nSales Operations | Processly',
      sender: 'sales@processly.com',
      sender_email: 'sales@processly.com',
      type: 'email',
      is_read: true,
      is_email_sent: true,
      metadata: {
        quotation_id: 'QT-2026-501',
        client: 'Reliance Retail',
      },
    },
  },
  {
    id: 'notif-draft-1',
    session_id: 'session-mail-draft-1',
    status: 'draft',
    created_at: new Date(Date.now() - 1000 * 60 * 300).toISOString(),
    message: {
      title: 'Draft: AI Proposed Response - Bulk Discount Terms',
      content: 'Dear Vikram,\n\nThank you for reaching out regarding the 1,200m GI Pipe order. Based on your volume requirements, we are pleased to offer a 7.5% volume tier rebate.\nEstimated dispatch TAT is 4 business days upon PO receipt.\n\nDrafted by Processly AI Assistant for review.',
      sender: 'ai-assistant@processly.com',
      sender_email: 'ai-assistant@processly.com',
      type: 'email',
      is_read: true,
      metadata: {
        is_ai_draft: true,
        target_client: 'Tata Engineering',
      },
    },
  },
  {
    id: 'notif-mod-1',
    session_id: 'session-task-1',
    status: 'unread',
    created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    message: {
      title: '📋 New Task Assigned: Q4 Compliance Review',
      content: 'Operations Manager assigned you a new unique task: "Complete Q4 Statutory Compliance Audit". Due date: Tomorrow, 5:00 PM.',
      sender: 'operations@processly.com',
      sender_email: 'operations@processly.com',
      type: 'task_assigned',
      link_url: '/my-tasks',
      is_read: false,
      metadata: {
        task_id: 'TASK-Q4-01',
        module: 'checklist',
      },
    },
  },
  {
    id: 'notif-mod-2',
    session_id: 'session-leave-1',
    status: 'read',
    created_at: new Date(Date.now() - 1000 * 60 * 360).toISOString(),
    message: {
      title: '✅ Leave Approved: 16 Oct to 19 Oct',
      content: 'Admin approved your upcoming festival leave request. Task handover confirmed to team substitute.',
      sender: 'admin@processly.com',
      sender_email: 'admin@processly.com',
      type: 'leave_approved',
      link_url: '/leave',
      is_read: true,
      metadata: {
        leave_id: 'LV-449',
        module: 'hr',
      },
    },
  },
  {
    id: 'notif-mod-3',
    session_id: 'session-sys-1',
    status: 'read',
    created_at: new Date(Date.now() - 1000 * 60 * 720).toISOString(),
    message: {
      title: '📢 Module Announcement: GST Portal Sync Active',
      content: 'Sales and Purchase modules have now synchronized with the e-invoice portal. Please review your pending E-Way bills.',
      sender: 'system@processly.com',
      sender_email: 'system@processly.com',
      type: 'announcement',
      link_url: '/sales',
      is_read: true,
      metadata: {
        module: 'sales',
      },
    },
  },
];

export const INITIAL_HISTORY = [];

export const INITIAL_SETTINGS = {
  company_name: 'Acme Corporate Corp',
  company_logo: '',
  date_format: 'dd/MM/yyyy',
  time_format: '12h',
  default_priority: 'Medium',
  default_reminder: '1 Day Before',
  require_remarks_on_not_done: true,
  require_proof_attachment: false,
  extension_approval_required: true,
  on_time_score: 100,
  late_deduction_per_day: 10,
  overdue_score: 0,
};
