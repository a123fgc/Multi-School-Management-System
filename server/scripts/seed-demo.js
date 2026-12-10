import { env } from '../src/config/env.js';
import { migrationPool, platformPool, adminPool } from '../src/database/platformPool.js';
import {
  tenantPoolManager,
  tenantSchemaNameFromSchoolCode,
} from '../src/database/tenantPoolManager.js';
import { SchoolManagementService } from '../src/modules/school-management/school-management.service.js';
import { superAdminService } from '../src/modules/super-admin/super-admin.service.js';

const demoSchoolName = 'SchoolSuite Demo School';
const demoAccounts = {
  admin: { email: 'demo-admin@schoolsuite.example.test', fullName: 'Demo Administrator' },
  principal: { email: 'demo-principal@schoolsuite.example.test', fullName: 'Demo Principal' },
  teacher: { email: 'demo-teacher@schoolsuite.example.test', fullName: 'Demo Teacher' },
  student: { email: 'demo-student@schoolsuite.example.test', fullName: 'Demo Student' },
};

function assertDemoConfiguration() {
  if (env.nodeEnv === 'production') {
    throw new Error('Demo seeding is disabled when NODE_ENV=production.');
  }
  if (process.env.ALLOW_DEMO_SEED !== '1') {
    throw new Error('Set ALLOW_DEMO_SEED=1 to explicitly enable demo seeding.');
  }
  const password = process.env.DEMO_PASSWORD;
  if (
    typeof password !== 'string'
    || password.length < 12
    || Buffer.byteLength(password, 'utf8') > 72
  ) {
    throw new Error('Set DEMO_PASSWORD to at least 12 characters and no more than 72 UTF-8 bytes.');
  }
  return password;
}

async function findPlatformAccount(email) {
  const result = await platformPool.query(
    `SELECT id, email, full_name, role, is_active
     FROM platform_users WHERE lower(email) = lower($1)`,
    [email],
  );
  if (result.rowCount > 1) throw new Error(`More than one platform account matches ${email}.`);
  const account = result.rows[0];
  if (account && (!account.is_active || account.role !== 'admin')) {
    throw new Error(`Existing demo account ${email} is inactive or has an unexpected role.`);
  }
  return account ?? null;
}

async function ensurePlatformAdmin(password, actor) {
  const existing = await findPlatformAccount(demoAccounts.admin.email);
  if (existing) return existing;
  return superAdminService.createAdmin({
    email: demoAccounts.admin.email,
    fullName: demoAccounts.admin.fullName,
    password,
  }, actor);
}

async function findOrCreateSchool(password, admin, actor) {
  const existing = await platformPool.query(
    `SELECT id, name, school_code, schema_name, is_active
     FROM schools WHERE name = $1 ORDER BY created_at`,
    [demoSchoolName],
  );
  if (existing.rowCount > 1) {
    throw new Error(`Multiple schools are named "${demoSchoolName}"; resolve duplicates before seeding.`);
  }
  if (existing.rows[0]) {
    const school = existing.rows[0];
    if (!school.is_active) throw new Error('The existing demo school is inactive; refusing to reactivate it.');
    const assignment = await platformPool.query(
      'SELECT 1 FROM school_admins WHERE school_id = $1 AND admin_id = $2',
      [school.id, admin.id],
    );
    if (assignment.rowCount === 0) {
      await superAdminService.createAssignment({ schoolId: school.id, adminId: admin.id }, actor);
    }
    return school;
  }

  const created = await superAdminService.createSchool({
    name: demoSchoolName,
    adminId: admin.id,
    email: 'demo-school@schoolsuite.example.test',
    principal: {
      ...demoAccounts.principal,
      password,
    },
  }, actor);
  return {
    id: created.id,
    name: created.name,
    schoolCode: created.schoolCode,
    schema_name: tenantSchemaNameFromSchoolCode(created.schoolCode),
    is_active: true,
  };
}

async function ensureTenantUser(pool, role, account, password, create) {
  const result = await pool.query(
    `SELECT id, role, is_active
     FROM users WHERE lower(email) = lower($1)`,
    [account.email],
  );
  if (result.rowCount > 1) throw new Error(`More than one school account matches ${account.email}.`);
  const existing = result.rows[0];
  if (existing) {
    if (!existing.is_active || existing.role !== role) {
      throw new Error(`Existing demo account ${account.email} is inactive or has an unexpected role.`);
    }
    return existing.id;
  }
  return (await create({ ...account, password })).id;
}

async function seedDemo() {
  const password = assertDemoConfiguration();
  const superAdminResult = await platformPool.query(
    `SELECT id, role FROM platform_users
     WHERE role = 'super_admin' AND is_active = true
     ORDER BY created_at LIMIT 1`,
  );
  const superAdmin = superAdminResult.rows[0];
  if (!superAdmin) {
    throw new Error('Create an active Super Admin first with npm run db:create-super-admin.');
  }

  const platformActor = {
    user: { id: superAdmin.id, role: 'super_admin', scope: 'platform' },
    ipAddress: '127.0.0.1',
  };
  const admin = await ensurePlatformAdmin(password, platformActor);
  const school = await findOrCreateSchool(password, admin, platformActor);
  const tenantPool = await tenantPoolManager.getPool(school.schema_name);
  const management = new SchoolManagementService();
  const tenantActor = {
    user: { id: admin.id, role: 'admin', scope: 'platform' },
    ipAddress: '127.0.0.1',
  };

  try {
    const principalId = await ensureTenantUser(
      tenantPool,
      'principal',
      demoAccounts.principal,
      password,
      (input) => management.createPrincipal(tenantPool, input, tenantActor),
    );
    const teacherId = await ensureTenantUser(
      tenantPool,
      'teacher',
      demoAccounts.teacher,
      password,
      (input) => management.createTeacher(tenantPool, input, tenantActor),
    );

    const year = new Date().getFullYear();
    const sessionName = `Demo ${year}-${year + 1}`;
    const sessions = await management.listAcademicSessions(tenantPool);
    let session = sessions.find((item) => item.name === sessionName)
      ?? sessions.find((item) => item.isCurrent);
    if (!session) {
      session = await management.createAcademicSession(tenantPool, {
        name: sessionName,
        startDate: `${year}-08-01`,
        endDate: `${year + 1}-07-31`,
        isCurrent: true,
      }, tenantActor);
    }

    const classResult = await tenantPool.query(
      'SELECT id FROM classes WHERE academic_session_id = $1 AND name = $2',
      [session.id, 'Grade 5'],
    );
    const classRecord = classResult.rows[0]
      ?? await management.createClass(tenantPool, {
        academicSessionId: session.id,
        name: 'Grade 5',
        description: null,
      }, tenantActor);
    const sectionResult = await tenantPool.query(
      'SELECT id FROM sections WHERE class_id = $1 AND name = $2',
      [classRecord.id, 'A'],
    );
    const section = sectionResult.rows[0]
      ?? await management.createSection(tenantPool, {
        classId: classRecord.id,
        name: 'A',
        capacity: 30,
      }, tenantActor);
    const subjectResult = await tenantPool.query(
      'SELECT id FROM subjects WHERE subject_code = $1',
      ['DEMO-MATH'],
    );
    const subject = subjectResult.rows[0]
      ?? await management.createSubject(tenantPool, {
        name: 'Demo Mathematics',
        subjectCode: 'DEMO-MATH',
        description: null,
      }, tenantActor);

    const studentId = await ensureTenantUser(
      tenantPool,
      'student',
      demoAccounts.student,
      password,
      (input) => management.createStudent(tenantPool, {
        ...input,
        classId: classRecord.id,
        sectionId: section.id,
      }, tenantActor),
    );
    const assignment = await tenantPool.query(
      `SELECT 1 FROM teacher_subjects
       WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3 AND section_id = $4`,
      [teacherId, subject.id, classRecord.id, section.id],
    );
    if (assignment.rowCount === 0) {
      await management.createTeacherSubject(tenantPool, {
        teacherId,
        subjectId: subject.id,
        classId: classRecord.id,
        sectionId: section.id,
      }, tenantActor);
    }

    console.log('Demo school seeded. Use the same DEMO_PASSWORD value for each demo account.');
    console.log(`School code: ${school.school_code ?? school.schoolCode}`);
    for (const [role, account] of Object.entries(demoAccounts)) {
      console.log(`${role}: ${account.email}`);
    }
    console.log(`Principal account ID: ${principalId}; student account ID: ${studentId}.`);
  } finally {
  }
}

try {
  await seedDemo();
} catch (error) {
  console.error('Demo seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await tenantPoolManager.close();
  await Promise.all([platformPool.end(), migrationPool.end(), adminPool.end()]);
}